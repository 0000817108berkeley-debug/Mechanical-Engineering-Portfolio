import { hash } from "bcryptjs";
// A small provisioning helper: the password enters through hidden stdin only.
// Pipe its JSON output directly to secret configuration; never commit the value.
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.setEncoding("utf8");
let input = "";
process.stdout.write("Ready for password on hidden stdin.\n");
process.stdin.on("data", async (chunk) => {
  input += chunk;
  if (!input.includes("\n") && !input.includes("\r")) return;
  process.stdin.pause();
  const password = input.split(/[\r\n]/, 1)[0];
  input = "";
  if (!password || Buffer.byteLength(password) > 72) {
    process.stderr.write("Password must be 1–72 UTF-8 bytes.\n");
    process.exit(1);
  }
  const passwordHash = await hash(password, 12);
  process.stdout.write(JSON.stringify({ passwordHash }) + "\n");
  process.exit(0);
});
