import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { OrderItem } from "./order-item.entity";
import { ProductReturn } from "./product-return.entity";

// One product of a return. Name, model and options are copied from the order.
@Entity("product_return_items")
export class ProductReturnItem {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => ProductReturn, (productReturn) => productReturn.items, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "productReturnId" })
  productReturn!: ProductReturn;

  @Index()
  @Column({ type: "uuid" })
  productReturnId!: string;

  @ManyToOne(() => OrderItem, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "orderItemId" })
  orderItem!: OrderItem | null;

  @Index()
  @Column({ type: "uuid", nullable: true })
  orderItemId!: string | null;

  @Column({ type: "varchar" })
  productName!: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  model!: string | null;

  @Column({ type: "text", nullable: true })
  options!: string | null;

  @Column({ type: "integer" })
  quantity!: number;

  @Column({ type: "varchar", length: 100, nullable: true })
  returnReason!: string | null;

  @Column({ type: "boolean", default: false })
  opened!: boolean;
}
