import powerbiVisualsConfigs from "eslint-plugin-powerbi-visuals";

export default [
    powerbiVisualsConfigs.configs.recommended,
    {
        ignores: ["node_modules/**", "dist/**", ".vscode/**", ".tmp/**", "harness/**", "tools/**", "sample-data/**", "docs/**", "assets/**", "webpack.statistics.*"],
    },
];
