// Runs the Next.js server (dev or prod, whatever npm script is given), then
// prints the two links people actually need once it answers. Next's own
// "Network:" line shows the container's address, which no other device can use.
// HOST_LAN_IP and PUBLIC_PORT come from docker-compose (.env).
const { spawn } = require("child_process");

const script = process.argv[2] || "dev";
const port = process.env.PUBLIC_PORT || "3000";
const lan = (process.env.HOST_LAN_IP || "").split(",")[0].trim();

const child = spawn("npm", ["run", script], { stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => process.exit(code ?? 0));

async function announce() {
  for (let i = 0; i < 240; i++) {
    try {
      const res = await fetch("http://127.0.0.1:3000/");
      if (res.status < 500) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log([
    "",
    "  GameTable is ready",
    `  On this computer:  http://localhost:${port}`,
    lan
      ? `  On your network:   http://${lan}:${port}   (players' phones, tablets, laptops)`
      : "  On your network:   set HOST_LAN_IP in .env (find it with: hostname -I) to see the link",
    "",
  ].join("\n"));
}
announce();
