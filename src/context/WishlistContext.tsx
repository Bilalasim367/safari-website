"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "./AuthContext";

interface WishlistContextType {
  items: string[];
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (productId: string) => void;
  loading: boolean;
}

const WishlistContext = createContext<WishlistContextType | undefined>(undefined);

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    if (!user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setItems([]);
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const res = await fetch('/api/wishlist');
        const data = await res.json();
        if (!cancelled) setItems(data.wishlist || []);
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [user]);

  const isWishlisted = useCallback((productId: string) => {
    return items.includes(productId);
  }, [items]);

  const toggleWishlist = useCallback(async (productId: string) => {
    if (!user) {
      toast("Please log in to save favourites");
      return;
    }

    const was = items.includes(productId);
    const add = (prev: string[]) => (prev.includes(productId) ? prev : [...prev, productId]);
    const remove = (prev: string[]) => prev.filter(id => id !== productId);

    // Show the change at once, and undo it if the server does not accept it.
    setItems(was ? remove : add);

    try {
      const res = await fetch('/api/wishlist', {
        method: was ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      setItems(was ? add : remove);
      toast.error("Could not update your wishlist. Please try again.");
    }
  }, [items, user]);

  return (
    <WishlistContext.Provider value={{ items, isWishlisted, toggleWishlist, loading }}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) {
    throw new Error("useWishlist must be used within a WishlistProvider");
  }
  return context;
}
