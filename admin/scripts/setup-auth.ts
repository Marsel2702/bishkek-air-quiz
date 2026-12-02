import { randomBytes } from "node:crypto";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { buildTotpUri, generateTotpSecret, hashPassword } from "../src/lib/auth/crypto";

async function main() {
  const passwordArg = process.argv.find((a) => a.startsWith("--password="));
  const totpFlag = process.argv.includes("--totp");

  let password = passwordArg ? passwordArg.slice("--password=".length).trim() : "";
  let enableTotp = totpFlag;

  if (!password) {
    const rl = readline.createInterface({ input, output });
    try {
      password = (await rl.question("Введите пароль владельца для админ-панели (мин. 8 символов): ")).trim();
      if (password.length < 8) {
        console.error("Пароль должен быть не короче 8 символов.");
        process.exit(1);
      }
      if (!totpFlag) {
        const answer = (await rl.question("Включить 2FA Google Authenticator (TOTP)? [y/N]: ")).trim().toLowerCase();
        enableTotp = answer === "y" || answer === "yes" || answer === "д" || answer === "да";
      }
    } finally {
      rl.close();
    }
  }

  const passwordHash = hashPassword(password);
  const sessionSecret = randomBytes(32).toString("hex");
  const apiKey = "aera_api_" + randomBytes(24).toString("hex");
  const cronSecret = "aera_cron_" + randomBytes(24).toString("hex");
  const totpSecret = enableTotp ? generateTotpSecret() : "";

  console.log("\n=== Скопируйте эти строки в admin/.env.local и Vercel Environment Variables ===\n");
  console.log(`ADMIN_PASSWORD_HASH=${passwordHash}`);
  console.log(`ADMIN_SESSION_SECRET=${sessionSecret}`);
  console.log(`ADMIN_API_KEY=${apiKey}`);
  console.log(`CRON_SECRET=${cronSecret}`);
  if (totpSecret) {
    console.log(`ADMIN_TOTP_SECRET=${totpSecret}`);
    console.log("\n=== Ссылка для добавления 2FA в Google Authenticator / 1Password ===");
    console.log(buildTotpUri(totpSecret));
  } else {
    console.log("# ADMIN_TOTP_SECRET= (не включён)");
  }
  console.log("");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
