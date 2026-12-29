import { Request, Response } from "express";
import { createGuestOrder } from "../services/guest-order.service";
import { respondError } from "../utils/api-error";
import { actorDetails } from "./order.controller";

export const GuestOrderController = {
  create: async (req: Request, res: Response) => {
    try {
      res
        .status(201)
        .json(await createGuestOrder(req.body, actorDetails(req.user)));
    } catch (error) {
      respondError(res, error);
    }
  },
};
