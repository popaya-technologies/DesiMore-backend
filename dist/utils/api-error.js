"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.respondError = exports.validationMessage = exports.ApiError = void 0;
class ApiError extends Error {
    constructor(status, message, errors) {
        super(message);
        this.status = status;
        this.errors = errors;
    }
}
exports.ApiError = ApiError;
// The first problem found by class-validator, as text a form can show.
const validationMessage = (errors) => {
    var _a, _b, _c;
    for (const error of errors) {
        const message = (_b = Object.values((_a = error.constraints) !== null && _a !== void 0 ? _a : {})[0]) !== null && _b !== void 0 ? _b : (((_c = error.children) === null || _c === void 0 ? void 0 : _c.length) ? (0, exports.validationMessage)(error.children) : "");
        if (message)
            return message;
    }
    return errors.length ? "Validation failed" : "";
};
exports.validationMessage = validationMessage;
const respondError = (res, error) => {
    if (error instanceof ApiError) {
        res
            .status(error.status)
            .json(Object.assign({ message: error.message }, (error.errors ? { errors: error.errors } : {})));
        return;
    }
    if (["23505", "23503"].includes(error.code)) {
        res.status(409).json({ message: "Conflicting or referenced data" });
        return;
    }
    if (error.code === "22P02") {
        res.status(400).json({ message: "Invalid identifier or value" });
        return;
    }
    console.error(error);
    res.status(500).json({ message: "Internal server error" });
};
exports.respondError = respondError;
