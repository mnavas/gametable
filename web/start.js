// Runs the web server, then prints the two links people actually need once it answers.
// (Next's own "Network:" line shows the container's address, which no other device can use.)
// HOST_LAN_IP and PUBLIC_PORT come from docker-compose (.env).
const port = process.env.PUBLIC_PORT || "3000";
const lan = (process.env.HOST_LAN_IP || "").split(",")[0].trim();

require("./server.js");

async function announce() {
  for (let i = 0; i < 240; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/`);
      if (res.status < 500) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log([
    "",
    "  GameTable is ready",
    `  On this computer:  http://localhost:${port}`,
    lan
      ? `  On your network:   http://${lan}:${port}   (phones, tablets, laptops and the TV)`
      : "  On your network:   run ./gametable hostname to see the link, or set HOST_LAN_IP in .env",
    "",
  ].join("\n"));
}
announce();
