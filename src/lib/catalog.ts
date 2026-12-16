import type { Brand, Product } from '../types';

// Brand "plugins". Adding a brand = adding a row here (later: served from the backend).
export const BRANDS: Brand[] = [
  { id: 'arcteryx', name: "Arc'teryx", domain: 'arcteryx.com', category: 'Outdoor' },
  { id: 'thenorthface', name: 'The North Face', domain: 'thenorthface.com', category: 'Outdoor' },
  { id: 'patagonia', name: 'Patagonia', domain: 'patagonia.com', category: 'Outdoor' },
  { id: 'potterybarn', name: 'Pottery Barn', domain: 'potterybarn.com', category: 'Home' },
  { id: 'westelm', name: 'West Elm', domain: 'westelm.com', category: 'Home' },
  { id: 'crateandbarrel', name: 'Crate & Barrel', domain: 'crateandbarrel.com', category: 'Home' },
  { id: 'nike', name: 'Nike', domain: 'nike.com', category: 'Shoes' },
  { id: 'adidas', name: 'Adidas', domain: 'adidas.com', category: 'Shoes' },
  { id: 'newbalance', name: 'New Balance', domain: 'newbalance.com', category: 'Shoes' },
  { id: 'jcrew', name: 'J.Crew', domain: 'jcrew.com', category: 'Clothing' },
  { id: 'levis', name: "Levi's", domain: 'levi.com', category: 'Clothing' },
  { id: 'lululemon', name: 'lululemon', domain: 'lululemon.com', category: 'Clothing' },
  { id: 'sephora', name: 'Sephora', domain: 'sephora.com', category: 'Beauty' },
  { id: 'lego', name: 'LEGO', domain: 'lego.com', category: 'Toys' },
  { id: 'williamssonoma', name: 'Williams Sonoma', domain: 'williams-sonoma.com', category: 'Kitchen' },
  { id: 'apple', name: 'Apple', domain: 'apple.com', category: 'Tech' },
];

export const brandById = (id: string) => BRANDS.find((b) => b.id === id);
export const brandByName = (name: string) =>
  BRANDS.find((b) => b.name.toLowerCase() === name.trim().toLowerCase());

// PLACEHOLDER feed data so the feed has something to show before a real product
// source (retailer/affiliate API) is wired up. Titles and prices are illustrative, not live.
const SAMPLES: Record<string, [string, number][]> = {
  arcteryx: [['Insulated Hoody', 349], ['Shell Jacket', 599], ['Merino Beanie', 55]],
  thenorthface: [['Fleece Pullover', 120], ['Down Parka', 330]],
  patagonia: [['Better Sweater', 149], ['Daypack', 99]],
  potterybarn: [['Waffle Throw Blanket', 89], ['Stoneware Mug Set', 48]],
  westelm: [['Linen Duvet Cover', 159], ['Ceramic Vase', 39]],
  crateandbarrel: [['Wine Glass Set', 45], ['Serving Board', 70]],
  nike: [['Court Sneaker', 110], ['Training Hoodie', 75]],
  adidas: [['Classic Sneaker', 100], ['Track Jacket', 80]],
  newbalance: [['Runner 574', 90], ['Crew Sweatshirt', 70]],
  jcrew: [['Cashmere Sweater', 168], ['Oxford Shirt', 98]],
  levis: [['501 Original Jeans', 80], ['Trucker Jacket', 98]],
  lululemon: [['Define Jacket', 128], ['Everywhere Belt Bag', 38]],
  sephora: [['Lip Set', 32], ['Skincare Kit', 60]],
  lego: [['Botanical Bouquet', 60], ['Tabletop Set', 120]],
  williamssonoma: [['Dutch Oven', 400], ['Chef Knife', 150]],
  apple: [['AirPods', 129], ['Watch Band', 49]],
};

export const PRODUCTS: Product[] = Object.entries(SAMPLES).flatMap(([brandId, rows]) =>
  rows.map(([title, price], i) => ({
    id: `${brandId}-${i}`,
    brandId,
    title,
    price,
    url: `https://${brandById(brandId)!.domain}`,
  })),
);

export const searchBrands = (q: string) => {
  const s = q.trim().toLowerCase();
  if (!s) return BRANDS;
  return BRANDS.filter((b) => b.name.toLowerCase().includes(s) || b.category.toLowerCase().includes(s));
};
