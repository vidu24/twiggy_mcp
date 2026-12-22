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

/** Official Twiggy Genie v1 dataset shapes (`data/twiggy_genie_v1/`). */
export interface OfficialRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface OfficialDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface OfficialIntent {
  id: number;
  profile: {
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    confirm_before_order?: boolean;
    refuse_or_alternative?: boolean;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
  };
}
