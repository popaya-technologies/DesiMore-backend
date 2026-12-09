// server.ts
import app from "./app";
import { AppDataSource } from "./data-source";
import * as dotenv from "dotenv";
import { installErrorLogger } from "./utils/error-logger";

dotenv.config();
installErrorLogger();

const PORT = process.env.PORT || 8000;

// Initialize database and start server
AppDataSource.initialize()
  .then(() => {
    console.log("Database connected");
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Database connection failed", error);
  });

console.log(
  "Registered entities:",
  AppDataSource.entityMetadatas.map((e) => e.name),
);
