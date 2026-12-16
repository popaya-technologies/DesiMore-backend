import "reflect-metadata";
import { DataSource } from "typeorm";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config();


const fileExtension = path.extname(__filename);
const sslEnabled = process.env.DB_SSL === "true";

export const AppDataSource = new DataSource({
  type: "postgres",

  ...(process.env.DATABASE_URL
    ? {
        url: process.env.DATABASE_URL,
      }
    : {
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT || "5432"),
        username: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
      }),

  ssl: sslEnabled
    ? {
        rejectUnauthorized: false,
      }
    : false,

  synchronize: false,
  logging: ["error"],

  entities: [path.join(__dirname, "entities", "**", `*${fileExtension}`)],
  migrations: [path.join(__dirname, "migrations", "**", `*${fileExtension}`)],

  subscribers: [],
});
