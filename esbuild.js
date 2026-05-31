const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

// Webview libraries we copy out of node_modules into media/vendor so the
// graph works offline (no CDN dependency). Paths mirror the old unpkg URLs.
const VENDOR_FILES = [
	['cytoscape', 'dist', 'cytoscape.min.js'],
	['dagre', 'dist', 'dagre.min.js'],
	['cytoscape-dagre', 'cytoscape-dagre.js'],
	// fcose (fast force-directed layout) + its transitive UMD deps.
	['layout-base', 'layout-base.js'],
	['cose-base', 'cose-base.js'],
	['cytoscape-fcose', 'cytoscape-fcose.js'],
];

function copyVendor() {
	const vendorDir = path.join(__dirname, 'media', 'vendor');
	fs.mkdirSync(vendorDir, { recursive: true });
	for (const parts of VENDOR_FILES) {
		const src = path.join(__dirname, 'node_modules', ...parts);
		const dest = path.join(vendorDir, parts[parts.length - 1]);
		fs.copyFileSync(src, dest);
	}
	console.log(`[vendor] copied ${VENDOR_FILES.length} webview libraries to media/vendor`);
}

/**
 * @type {import('esbuild').Plugin}
 */
const esbuildProblemMatcherPlugin = {
	name: 'esbuild-problem-matcher',

	setup(build) {
		build.onStart(() => {
			console.log('[watch] build started');
		});
		build.onEnd((result) => {
			result.errors.forEach(({ text, location }) => {
				console.error(`✘ [ERROR] ${text}`);
				console.error(`    ${location.file}:${location.line}:${location.column}:`);
			});
			console.log('[watch] build finished');
		});
	},
};

async function main() {
	copyVendor();

	const ctx = await esbuild.context({
		entryPoints: [
			'src/extension.ts'
		],
		bundle: true,
		format: 'cjs',
		minify: production,
		sourcemap: !production,
		sourcesContent: false,
		platform: 'node',
		outfile: 'dist/extension.js',
		external: ['vscode'],
		logLevel: 'silent',
		plugins: [
			/* add to the end of plugins array */
			esbuildProblemMatcherPlugin,
		],
	});
	if (watch) {
		await ctx.watch();
	} else {
		await ctx.rebuild();
		await ctx.dispose();
	}
}

main().catch(e => {
	console.error(e);
	process.exit(1);
});
