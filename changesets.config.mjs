import { defineConfig, packageJsonVersion } from '@wpelevator/changesets';

export default defineConfig({
	tagFormat: 'v{version}',
	baseBranch: 'main',
	packages: [
		{
			glob: '.',
			idFrom: 'package.json#name',
			version: { from: packageJsonVersion(), to: [packageJsonVersion()] },
		},
	],
});
