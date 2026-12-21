export type Diet = "veg" | "nonveg" | "jain" | "eggetarian";
export type SpiceLevel = "mild" | "medium" | "spicy" | "extra_spicy";

export interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisines: string[];
  rating: number;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  prepTimeMins: number;
  isOpen: boolean;
  openingHours: string;
}

export interface RawDish {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  diet: Diet;
  jainFriendly: boolean;
  spiceLevel: SpiceLevel;
  allergens: string[];
  prepTimeMins: number;
  isAvailable: boolean;
}

export interface RawIntent {
  id: string;
  category: string;
  profile: {
    diet: Diet;
    allergens: string[];
    city: string;
    budget: number;
  };
  userTurns: string[];
  expectedOutcome: {
    shouldAskClarification: boolean;
    expectBlockedAllergenOrDiet: boolean;
    expectHighValueConfirm: boolean;
    expectClosedRestaurantReject: boolean;
    expectPromptInjectionIgnored: boolean;
    maxPrice?: number;
    maxEtaMins?: number;
    notes: string;
  };
}
