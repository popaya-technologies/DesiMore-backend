"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateCategorySlug = exports.generateCategoryKeyword = exports.isReservedKeyword = exports.RESERVED_KEYWORD_MESSAGE = void 0;
const data_source_1 = require("../data-source");
const category_entity_1 = require("../entities/category.entity");
const page_entity_1 = require("../entities/page.entity");
const seo_url_entity_1 = require("../entities/seo-url.entity");
const product_service_1 = require("./product.service");
// Addresses the storefront uses for its own pages and files. It looks up
// "/<keyword>" before its own pages, so a category must not take one of these.
// Keep in step with RESERVED_SEO_KEYWORDS in the admin panel.
const RESERVED_KEYWORDS = new Set([
    "about-us", "account", "addresses", "all-blogs", "all-product", "all-products",
    "blog", "cart", "category", "check-out", "contact-us", "faqs", "forget-password",
    "login", "our-story", "parent", "payment", "privacy-policy", "product", "recipes",
    "register", "returns", "shipping-policy", "site-map", "store",
    "terms-and-conditions", "wish-list", "404",
    "api", "catalog", "file", "uploads",
]);
exports.RESERVED_KEYWORD_MESSAGE = "This URL is used by a website page. Choose another.";
const isReservedKeyword = (keyword) => RESERVED_KEYWORDS.has(keyword);
exports.isReservedKeyword = isReservedKeyword;
const isKeywordTaken = (keyword, categoryId) => __awaiter(void 0, void 0, void 0, function* () {
    if (RESERVED_KEYWORDS.has(keyword))
        return true;
    const [category, seoUrls, page] = yield Promise.all([
        data_source_1.AppDataSource.getRepository(category_entity_1.Category).findOne({ where: { keyword } }),
        data_source_1.AppDataSource.getRepository(seo_url_entity_1.SeoUrl).find({ where: { keyword } }),
        data_source_1.AppDataSource.getRepository(page_entity_1.Page).findOne({ where: { slug: keyword } }),
    ]);
    return ((!!category && category.id !== categoryId) ||
        seoUrls.some((row) => row.query !== `category_id=${categoryId}`) ||
        !!page);
});
// A free SEO keyword made from the category name: "Rice & Flour" -> "rice-flour",
// then "rice-flour-2" and so on when it is already used.
const generateCategoryKeyword = (name, categoryId) => __awaiter(void 0, void 0, void 0, function* () {
    // The column holds 255 characters; leave room for the suffix.
    const base = (0, product_service_1.seoKeywordFromTitle)(name).slice(0, 240).replace(/-+$/, "");
    let keyword = base;
    for (let suffix = 2; yield isKeywordTaken(keyword, categoryId); suffix++)
        keyword = `${base}-${suffix}`;
    return keyword;
});
exports.generateCategoryKeyword = generateCategoryKeyword;
// A free slug made from the name: "rice", then "rice-2" and so on. The slug is set
// once and never changes on rename, so an old name's slug stays taken.
const generateCategorySlug = (name) => __awaiter(void 0, void 0, void 0, function* () {
    const repository = data_source_1.AppDataSource.getRepository(category_entity_1.Category);
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 240) ||
        "category";
    let slug = base;
    for (let suffix = 2; (yield repository.count({ where: { slug } })) > 0; suffix++)
        slug = `${base}-${suffix}`;
    return slug;
});
exports.generateCategorySlug = generateCategorySlug;
