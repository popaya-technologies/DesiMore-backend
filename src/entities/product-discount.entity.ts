import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Product } from "./product.entity";
import { CustomerGroup } from "./customer-group.entity";
@Entity("product_discounts")
export class ProductDiscount {
  @PrimaryGeneratedColumn("uuid") id: string;
  @Column("uuid") productId: string;
  @ManyToOne(() => Product, { onDelete: "CASCADE" })
  @JoinColumn({ name: "productId" })
  product: Product;
  // Customer group the price applies to; a group with discounts cannot be deleted.
  @Column("uuid") customerGroupId: string;
  @ManyToOne(() => CustomerGroup, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "customerGroupId" })
  customerGroup: CustomerGroup;
  @Column("integer") quantity: number;
  @Column({ default: 0 }) priority: number;
  @Column({ type: "decimal", precision: 10, scale: 2 }) price: number;
  @Column({ type: "date", nullable: true }) dateStart: string | null;
  @Column({ type: "date", nullable: true }) dateEnd: string | null;
}
