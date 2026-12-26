import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../lib/api";
import { CartData } from "../types";
import { useAuth } from "./AuthContext";

const EMPTY_CART: CartData = {
  cart_id: null,
  restaurant: null,
  items: [],
  item_count: 0,
  subtotal: 0,
  delivery_fee: 0,
  tax: 0,
  total: 0,
  requires_high_value_confirm: false,
  guardrail_issues: [],
  snapshot_hash: "",
};

interface CartContextValue {
  cart: CartData;
  loading: boolean;
  refreshCart: () => Promise<void>;
  setCartDirect: (c: CartData) => void;
  addItem: (dishId: number, quantity?: number, replaceRestaurant?: boolean) => Promise<CartData>;
  updateItem: (itemId: number, quantity: number) => Promise<CartData>;
  removeItem: (itemId: number) => Promise<CartData>;
  clearCart: () => Promise<CartData>;
}

const CartContext = createContext<CartContextValue | null>(null);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [cart, setCart] = useState<CartData>(EMPTY_CART);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated) {
      setCart(EMPTY_CART);
      return;
    }
    setLoading(true);
    try {
      const data = await api.cart();
      setCart(data);
    } catch {
      setCart(EMPTY_CART);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const addItem = async (dishId: number, quantity = 1, replaceRestaurant = false) => {
    const data = await api.addToCart({ dish_id: dishId, quantity, replace_restaurant: replaceRestaurant });
    setCart(data);
    return data;
  };

  const updateItem = async (itemId: number, quantity: number) => {
    const data = await api.updateCartItem(itemId, { quantity });
    setCart(data);
    return data;
  };

  const removeItem = async (itemId: number) => {
    const data = await api.removeCartItem(itemId);
    setCart(data);
    return data;
  };

  const clearCart = async () => {
    const data = await api.clearCart();
    setCart(data);
    return data;
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        loading,
        refreshCart,
        setCartDirect: setCart,
        addItem,
        updateItem,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
