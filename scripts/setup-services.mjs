import { copyFile } from "node:fs/promises";
import { constants } from "node:fs";
try {
  await copyFile(".env.server.example", ".env.server", constants.COPYFILE_EXCL);
  console.log(
    "Created ignored .env.server. Fill it privately, then upload it to your development Supabase project.",
  );
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log(".env.server already exists; no settings were overwritten.");
}
