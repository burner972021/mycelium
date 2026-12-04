import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  ExplainMessage,
  ExplainRequest,
  Explainer,
  NO_MODEL_MESSAGE,
  parseExplainRequest,
} from '../ai/explain';
import { GraphStore } from '../graph/store';

const request: ExplainRequest = { requestId: 1, focusId: 'f', hiddenTypes: [], showRefs: true };

function makeStore(): GraphStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mycelium-explain-'));
  const file = path.join(dir, 'a.txt');
  fs.writeFileSync(file, 'function hello() {}\n');
  const store = new GraphStore();
  store.addNode({ id: 'f', label: 'hello', type: 'Function' });
  store.locations.set('f', { uri: vscode.Uri.file(file), startLine: 0, endLine: 0 });
  return store;
}

/** A stand-in model that records prompts and streams whatever `stream` yields. */
function fakeModel(stream: () => AsyncIterable<string>) {
  const prompts: string[] = [];
  const model = {
    name: 'Fake',
    sendRequest: async (messages: vscode.LanguageModelChatMessage[]) => {
      prompts.push((messages[0].content[0] as vscode.LanguageModelTextPart).value);
      return { text: stream() };
    },
  } as unknown as vscode.LanguageModelChat;
  return { prompts, select: async () => [model] };
}

async function run(
  explainer: Explainer,
  store: GraphStore,
  version = 1,
  token = new vscode.CancellationTokenSource().token,
  onMessage: (m: ExplainMessage) => void = () => {}
) {
  const messages: ExplainMessage[] = [];
  await explainer.explain(
    store,
    version,
    request,
    (m) => {
      messages.push(m);
      onMessage(m);
    },
    token
  );
  return messages;
}

const types = (messages: ExplainMessage[]) => messages.map((m) => m.type);

suite('Explain', () => {
  test('reports clearly when no model is available', async () => {
    const messages = await run(new Explainer(async () => []), makeStore());
    assert.deepStrictEqual(messages, [
      { type: 'explainError', requestId: 1, message: NO_MODEL_MESSAGE },
    ]);
  });

  test('sends source to the model and streams the reply', async () => {
    const fake = fakeModel(async function* () {
      yield 'one ';
      yield 'two';
    });
    const messages = await run(new Explainer(fake.select), makeStore());
    assert.deepStrictEqual(types(messages), [
      'explainStart', 'explainChunk', 'explainChunk', 'explainDone',
    ]);
    assert.ok(fake.prompts[0].includes('function hello() {}'));
  });

  test('keeps short children in the parent and elides long ones from it', async () => {
    const store = makeStore();
    const uri = store.locations.get('f')!.uri;
    fs.writeFileSync(
      uri.fsPath,
      ['function hello() {', '  const short = 1;', '  function long() {', '    a();', '    b();', '  }', '}'].join('\n')
    );
    store.locations.set('f', { uri, startLine: 0, endLine: 6 });
    for (const [id, startLine, endLine] of [['short', 1, 1], ['long', 2, 5]] as const) {
      store.addNode({ id, label: id, type: 'Function' });
      store.addEdge({ from: 'f', to: id, kind: 'contains' });
      store.locations.set(id, { uri, startLine, endLine });
    }
    const fake = fakeModel(async function* () {
      yield 'ok';
    });
    await run(new Explainer(fake.select), store);

    const prompt = fake.prompts[0];
    assert.strictEqual(prompt.split('const short = 1;').length, 2, 'short child sent once');
    assert.strictEqual(prompt.split('a();').length, 2, 'long child sent once');
    assert.ok(prompt.includes('[shown separately]'));
    assert.strictEqual(prompt.split('<source ').length, 3, 'parent and long child only');
  });

  test('explains a link, cached apart from its node', async () => {
    const store = makeStore();
    store.addNode({ id: 'g', label: 'other', type: 'Function' });
    store.addEdge({ from: 'f', to: 'g', kind: 'ref' });
    const fake = fakeModel(async function* () {
      yield 'ok';
    });
    const explainer = new Explainer(fake.select);
    await run(explainer, store);
    await explainer.explain(
      store, 1, { ...request, edgeTo: 'g' }, () => {}, new vscode.CancellationTokenSource().token
    );
    assert.strictEqual(fake.prompts.length, 2);
    assert.ok(fake.prompts[1].includes('other (TO, 1 inbound refs)'));
    assert.strictEqual(parseExplainRequest({ ...request, edgeTo: 5 }), undefined);
  });

  test('caches per graph version', async () => {
    const fake = fakeModel(async function* () {
      yield 'ok';
    });
    const explainer = new Explainer(fake.select);
    const store = makeStore();
    await run(explainer, store, 1);
    const again = await run(explainer, store, 1);
    assert.strictEqual(fake.prompts.length, 1);
    assert.deepStrictEqual(types(again), ['explainStart', 'explainChunk', 'explainDone']);
    await run(explainer, store, 2);
    assert.strictEqual(fake.prompts.length, 2);
  });

  test('reports a mid-stream model error and does not cache it', async () => {
    const fake = fakeModel(async function* () {
      yield 'partial';
      throw new Error('boom');
    });
    const explainer = new Explainer(fake.select);
    const store = makeStore();
    const messages = await run(explainer, store);
    const last = messages[messages.length - 1];
    assert.ok(last.type === 'explainError' && last.message.includes('boom'));
    await run(explainer, store);
    assert.strictEqual(fake.prompts.length, 2);
  });

  test('goes quiet after cancellation and does not cache', async () => {
    const fake = fakeModel(async function* () {
      yield 'first';
      yield 'second';
    });
    const explainer = new Explainer(fake.select);
    const store = makeStore();
    const source = new vscode.CancellationTokenSource();
    const messages = await run(explainer, store, 1, source.token, (m) => {
      if (m.type === 'explainChunk') {
        source.cancel();
      }
    });
    assert.deepStrictEqual(types(messages), ['explainStart', 'explainChunk']);
    await run(explainer, store);
    assert.strictEqual(fake.prompts.length, 2);
  });

  test('rejects a focus node that is no longer in the graph', async () => {
    const messages = await run(new Explainer(async () => []), new GraphStore());
    assert.ok(messages[0].type === 'explainError' && messages[0].message.includes('changed'));
  });

  test('ignores malformed webview messages', () => {
    assert.strictEqual(parseExplainRequest({ requestId: 1, focusId: 5 }), undefined);
    assert.strictEqual(parseExplainRequest({ ...request, hiddenTypes: [1] }), undefined);
    assert.deepStrictEqual(parseExplainRequest({ type: 'explain', ...request }), request);
  });
});
