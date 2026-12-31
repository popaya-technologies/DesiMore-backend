import { AppDataSource } from "../data-source";
import { Category } from "../entities/category.entity";
import { Page } from "../entities/page.entity";
import { SeoUrl } from "../entities/seo-url.entity";
import { seoKeywordFromTitle } from "./product.service";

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

const isKeywordTaken = async (keyword: string, categoryId?: string) => {
  if (RESERVED_KEYWORDS.has(keyword)) return true;
  const [category, seoUrls, page] = await Promise.all([
    AppDataSource.getRepository(Category).findOne({ where: { keyword } }),
    AppDataSource.getRepository(SeoUrl).find({ where: { keyword } }),
    AppDataSource.getRepository(Page).findOne({ where: { slug: keyword } }),
  ]);
  return (
    (!!category && category.id !== categoryId) ||
    seoUrls.some((row) => row.query !== `category_id=${categoryId}`) ||
    !!page
  );
};

// A free SEO keyword made from the category name: "Rice & Flour" -> "rice-flour",
// then "rice-flour-2" and so on when it is already used.
export const generateCategoryKeyword = async (
  name: string,
  categoryId?: string,
) => {
  // The column holds 255 characters; leave room for the suffix.
  const base = seoKeywordFromTitle(name).slice(0, 240).replace(/-+$/, "");
  let keyword = base;
  for (let suffix = 2; await isKeywordTaken(keyword, categoryId); suffix++)
    keyword = `${base}-${suffix}`;
  return keyword;
};
