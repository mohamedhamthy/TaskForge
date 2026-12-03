import mongoose from "mongoose";

export default async function teardownPlaywrightDatabase() {
  const uri = process.env.E2E_MONGODB_URI;
  if (!uri || !new URL(uri).pathname.startsWith("/taskforge_e2e_")) return;

  await mongoose.connect(uri);
  try {
    await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
}
