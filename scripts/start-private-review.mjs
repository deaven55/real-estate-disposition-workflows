import { spawn } from "node:child_process";

if (!process.env.CODESPACE_NAME || !process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) {
  console.error("Open the WholeStack Codespace before starting private review.");
  process.exit(1);
}

const port = 4173;
const dashboard = "https://" + process.env.CODESPACE_NAME + "-" + port + "." +
  process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN + "/";
const child = spawn(process.execPath, ["scripts/deal-review.mjs"], {
  stdio: "inherit",
  env: { ...process.env, WHOLESTACK_PRIVATE_CODESPACE: "1" },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.once("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1);
});
console.log("Open the private dashboard after the server starts: " + dashboard);
