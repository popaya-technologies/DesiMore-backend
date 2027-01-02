import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
} from "typeorm";
import { User } from "./user.entity";
import { OrderItem } from "./order-item.entity";
import { PaymentStatus } from "./payment.entity";

// Re-export PaymentStatus for other modules to use
export { PaymentStatus };

export enum OrderStatus {
  PENDING = "pending",
  CONFIRMED = "confirmed",
  PROCESSING = "processing",
  SHIPPED = "shipped",
  DELIVERED = "delivered",
  CANCELLED = "cancelled",
  REFUNDED = "refunded",
}

// Remove duplicate PaymentStatus enum - use the one from payment.entity.ts

@Entity("orders")
export class Order {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "jsonb", default: [], select: false })
  inventoryReservations: import("../services/inventory.service").InventoryReservation[];

  // Null for guest orders, which an admin creates for someone without an account.
  @ManyToOne(() => User, (user) => user.orders, { nullable: true })
  user: User | null;

  @Column({ type: "uuid", nullable: true })
  userId: string | null;

  @Column({ type: "varchar", unique: true })
  orderNumber: string;

  @OneToMany(() => OrderItem, (orderItem) => orderItem.order, { cascade: true })
  items: OrderItem[];

  @Column({ type: "decimal", precision: 12, scale: 2 })
  subtotal: number;

  @Column({ type: "decimal", precision: 12, scale: 2, default: 0 })
  tax: number;

  // Tax per tax rate at the time of the order, e.g. [{ name: "Sales Tax", amount: 6.63 }].
  @Column({ type: "jsonb", default: () => "'[]'::jsonb" })
  taxLines: Array<{
    taxRateId: string;
    name: string;
    rate: number;
    type: string;
    amount: number;
  }>;

  @Column({ type: "decimal", precision: 12, scale: 2, default: 0 })
  shipping: number;

  // The method the customer chose, e.g. "ups.03" and "UPS Ground". Null when
  // nothing is shipped, for guest orders and for orders from before it was saved.
  @Column({ type: "varchar", length: 50, nullable: true })
  shippingCode: string | null;

  @Column({ type: "varchar", length: 100, nullable: true })
  shippingMethod: string | null;

  @Column({ type: "decimal", precision: 12, scale: 2, default: 0 })
  discount: number;

  @Column({ type: "varchar", length: 255, nullable: true })
  couponCode: string | null;

  @Column({ type: "varchar", length: 255, nullable: true })
  giftVoucherCode: string | null;

  @Column({ type: "decimal", precision: 12, scale: 2, default: 0 })
  giftVoucherAmount: number;

  // True while the amount is back on the voucher (declined, cancelled or
  // refunded), so it is never returned twice.
  @Column({ type: "boolean", default: false })
  giftVoucherReturned: boolean;

  @Column({ type: "decimal", precision: 12, scale: 2 })
  total: number;

  @Column({ type: "varchar", length: 100, default: OrderStatus.PENDING })
  status: OrderStatus;

  @Column({ type: "varchar", length: 50, default: PaymentStatus.PENDING })
  paymentStatus: PaymentStatus;

  @Column({ type: "jsonb" })
  shippingAddress: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    country: string;
    zipCode: string;
  };

  @Column({ type: "jsonb", nullable: true })
  billingAddress?: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    country: string;
    zipCode: string;
  };

  @Column({ type: "varchar", nullable: true })
  paymentMethod: string;

  @Column({ type: "varchar", nullable: true })
  transactionId: string;

  @Column({ type: "text", nullable: true })
  notes: string;

  @Column({ type: "jsonb", nullable: true })
  tracking: {
    carrier: string;
    trackingNumber: string;
  } | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
