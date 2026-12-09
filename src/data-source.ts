import "reflect-metadata";
import { DataSource } from "typeorm";
import * as dotenv from "dotenv";
import { User } from "./entities/user.entity";
import { UserRole } from "./entities/user-role.entity";
import { Order } from "./entities/order.entity";
import { WholesaleOrderRequest } from "./entities/wholesale-order-request.entity";
import { Cart } from "./entities/cart.entity";

dotenv.config();

const isProduction = process.env.NODE_ENV === "production";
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

  // entities: [User, UserRole, Order, WholesaleOrderRequest, Cart],
  
  entities: ["src/entities/**/*.ts"],
  // entities: [isProduction ? "dist/entities/**/*.js" : "src/entities/**/*.ts"],

  migrations: [
    isProduction ? "dist/migrations/**/*.js" : "src/migrations/**/*.ts",
  ],

  subscribers: [],
});
