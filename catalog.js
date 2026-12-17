"use strict";

// racion.txt. Empty nutritional values are unknown, including for the alternative sides.
window.nutritionCatalog = [
  { id: "egg", name: "Яйца варёные", basis: "100g", servingGrams: 100, unitGrams: 50, kcal: 155 },
  { id: "oats", name: "Овсянка", basis: "custom", basisGrams: 40, servingGrams: 40, kcal: 164 },
  { id: "milk", name: "Молоко 3,2%", basis: "volume", basisMl: 150, servingMl: 150, kcal: 90 },
  { id: "bread", name: "Хлеб", basis: "custom", basisGrams: 40, servingGrams: 40, kcal: 96 },
  { id: "flax", name: "Лён молотый", basis: "custom", basisGrams: 10, servingGrams: 10, kcal: 53 },
  { id: "rice", name: "Рис сухой", basis: "100g", servingGrams: 100, kcal: 350 },
  { id: "chicken", name: "Грудка сырая", basis: "custom", basisGrams: 150, servingGrams: 150, kcal: 180 },
  { id: "cabbage", name: "Капуста", basis: "100g", servingGrams: 100, kcal: 25 },
  { id: "carrot", name: "Морковь", basis: "100g", servingGrams: 100, kcal: 35 },
  { id: "oil", name: "Масло", basis: "custom", basisGrams: 10, servingGrams: 10, kcal: 90 },
  { id: "yogurt", name: "Йогурт Epica", basis: "custom", basisGrams: 130, servingGrams: 130, kcal: 143 },
  { id: "apple", name: "Яблоко", basis: "custom", basisGrams: 200, servingGrams: 200, kcal: 104 },
  { id: "cookie", name: "Печенье", basis: "custom", basisGrams: 30, servingGrams: 30, kcal: 135 },
  { id: "tea", name: "Чай без сахара", basis: "volume", basisMl: 250, servingMl: 250, kcal: 0 },
  { id: "peanut", name: "Арахис несолёный", basis: "custom", basisGrams: 20, servingGrams: 20, kcal: 114 },
  { id: "buckwheat", name: "Гречка сухая", basis: "100g", servingGrams: 100 },
  { id: "pasta", name: "Макароны сухие", basis: "100g", servingGrams: 100 },
  { id: "salt", name: "Соль", basis: "100g" },
  { id: "spices", name: "Специи", basis: "100g" }
].map(({ kcal, ...product }) => ({
  ...product, values: { kcal: kcal ?? null, protein: null, fat: null, carbs: null }
}));

window.nutritionPlan = {
  breakfast: [["egg", 2, "unit"], ["oats", 40], ["milk", 150, "ml"], ["bread", 40], ["flax", 10]],
  lunch: [["rice", 100], ["chicken", 150], ["cabbage", 100], ["carrot", 50], ["oil", 10]],
  snack: [["yogurt", 130], ["apple", 200], ["cookie", 30], ["tea", 250, "ml"]],
  dinner: [["rice", 100], ["chicken", 150], ["cabbage", 100], ["carrot", 100], ["oil", 10]],
  lateSnack: [["milk", 250, "ml"], ["peanut", 20], ["apple", 200], ["cookie", 20], ["tea", 250, "ml"]]
};
