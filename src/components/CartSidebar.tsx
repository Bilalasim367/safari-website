"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { useCart } from "@/context/CartContext";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useUpsells, type UpsellProduct } from "@/hooks/useUpsells";
import ProductImageFallback from "@/components/ProductImageFallback";
import { useOrderTotals } from "@/hooks/useOrderTotals";

const UPSELL_LIMIT = 4;

export default function CartSidebar() {
  const { items, addItem, removeItem, updateQuantity, subtotal, isCartOpen, setIsCartOpen, hasUnavailableItems, removedNotice, dismissRemovedNotice } = useCart();
  const router = useRouter();
  // Settings are read when the bag opens, so an admin change shows next time.
  const totals = useOrderTotals(subtotal, isCartOpen);

  // Real catalogue rows only. When loading or on failure this is empty, so the
  // "You Might Also Like" block renders nothing rather than placeholder items.
  const { upsells, loading: upsellsLoading } = useUpsells(
    items.map((i) => i.id),
    UPSELL_LIMIT,
  );

  const handleAddSuggested = (e: React.MouseEvent, product: UpsellProduct) => {
    e.preventDefault();
    e.stopPropagation();
    addItem({
      id: product.id,
      name: product.name,
      price: product.price,
      image: product.image,
      size: product.size,
      quantity: 1,
    });
  };

  const handleCheckout = () => {
    if (hasUnavailableItems) return;
    setIsCartOpen(false);
    router.push('/checkout');
  };

  return (
    <>
      <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
        <SheetContent side="right" className="!w-full gap-0 sm:!max-w-md p-0 flex flex-col bg-white">
          <SheetHeader className="flex-row items-center px-5 py-4 border-b border-border">
            <div className="flex items-center gap-3">
              <svg className="w-5 h-5 text-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
              <SheetTitle className="text-lg font-semibold text-foreground">
                Your bag ({items.reduce((sum, item) => sum + item.quantity, 0)})
              </SheetTitle>
            </div>
          </SheetHeader>

          {removedNotice && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2 px-6 py-3 bg-amber-50 border-b border-amber-200 text-amber-900 text-sm"
            >
              <svg className="w-4 h-4 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
              <span className="flex-1">{removedNotice}</span>
              <button
                onClick={dismissRemovedNotice}
                aria-label="Dismiss notice"
                className="shrink-0 w-11 h-11 -my-2 -mr-2 flex items-center justify-center rounded-full hover:bg-amber-100 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-5 py-2">
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <div className="w-24 h-24 rounded-full bg-muted/50 flex items-center justify-center mb-6">
                  <svg className="w-12 h-12 text-muted-foreground/40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                  </svg>
                </div>
                <p className="text-foreground mb-1 font-serif text-xl">Your bag is empty</p>
                <p className="text-muted-foreground text-sm mb-8">Discover our collection of luxury fragrances</p>
                <Button onClick={() => setIsCartOpen(false)} className="bg-gold hover:bg-gold/90 text-black">Continue Shopping</Button>
              </div>
            ) : (
              <div className="space-y-0">
                {items.map((item) => (
<div key={`${item.id}-${item.size}`} className={`flex gap-4 py-5 border-b border-border last:border-b-0 ${item.unavailable ? 'opacity-70' : ''}`}>
                     <div className="relative w-20 h-24 sm:w-24 sm:h-28 bg-muted rounded-lg overflow-hidden flex-shrink-0">
                       {item.image ? (
                         <Image src={item.image} alt={item.name} fill sizes="96px" className="object-cover" />
                       ) : (
                         <ProductImageFallback />
                       )}
                     </div>
                     <div className="flex-1 flex flex-col justify-between py-0.5">
                       <div className="flex justify-between">
                         <div>
                           <h3 className="font-serif text-foreground text-base sm:text-lg leading-tight">{item.name}</h3>
                           <p className="text-muted-foreground text-xs mt-1 uppercase tracking-wider">{item.size}</p>
                           {item.unavailable && (
                             <p className="text-xs mt-1 text-red-600 font-medium">
                               Currently unavailable &mdash; remove to continue
                             </p>
                           )}
                         </div>
                         <button
                           onClick={() => removeItem(item.id, item.size)}
                           aria-label={`Remove ${item.name} from bag`}
                           className="w-11 h-11 shrink-0 -mr-3 -mt-3 flex items-center justify-center rounded-full text-muted-foreground hover:text-red-600 hover:bg-muted transition-colors"
                         >
                           <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18L18 6M6 6l12 12" />
                           </svg>
                         </button>
                       </div>
                       <div className="flex items-center justify-between mt-3">
                         <div className="flex items-center border border-border rounded-full overflow-hidden">
                           <button
                             onClick={() => updateQuantity(item.id, item.size, item.quantity - 1)}
                             disabled={item.unavailable}
                             aria-label={`Decrease quantity of ${item.name}`}
                             className="w-11 h-11 shrink-0 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-all duration-200 disabled:opacity-40 disabled:pointer-events-none"
                           >
                             &minus;
                           </button>
                           <span className="w-8 text-center text-foreground text-sm font-medium">{item.quantity}</span>
                           <button
                             onClick={() => updateQuantity(item.id, item.size, item.quantity + 1)}
                             disabled={item.unavailable}
                             aria-label={`Increase quantity of ${item.name}`}
                             className="w-11 h-11 shrink-0 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-all duration-200 disabled:opacity-40 disabled:pointer-events-none"
                           >
                             +
                           </button>
                         </div>
                         <p className="whitespace-nowrap font-semibold text-foreground">PKR {(item.price * item.quantity).toLocaleString()}</p>
                       </div>
                     </div>
                   </div>
                ))}
              </div>
            )}

            {(items.length > 0 && (upsells.length > 0 || upsellsLoading)) && (
              <div className="mt-6 pt-4 border-t border-muted/30">
                <p className="text-sm font-semibold text-foreground mb-3">
                  You Might Also Like
                </p>
                <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide -mx-5 px-5 min-h-[164px]">
                  {upsells.map((sp) => (
                    <Link
                      key={sp.id}
                      href={`/shop/${sp.slug}`}
                      className="flex-shrink-0 w-28 group"
                    >
                      <div className="relative w-28 h-28 bg-muted rounded-xl overflow-hidden mb-2 ring-1 ring-muted/20 group-hover:ring-gold/30 transition-all duration-300">
                        <Image src={sp.image} alt={sp.name} fill className="object-cover group-hover:scale-105 transition-transform duration-500" />
                        <button
                          onClick={(e) => handleAddSuggested(e, sp)}
                          aria-label={`Add ${sp.name} to cart`}
                          className="absolute bottom-1.5 right-1.5 w-11 h-11 rounded-full bg-gold text-black flex items-center justify-center hover:bg-gold/90 hover:scale-110 transition-all duration-200 shadow-md"
                        >
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                            <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                          </svg>
                        </button>
                      </div>
                      <p className="text-xs text-foreground font-medium truncate group-hover:text-gold-ink transition-colors">{sp.name}</p>
                      <p className="text-xs text-muted-foreground">{sp.size.toUpperCase()} &middot; PKR {sp.price.toLocaleString()}</p>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {items.length > 0 && (
            <div className="border-t border-muted/60 p-4 pt-5">
              <div className="space-y-2 mb-4">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Subtotal</span>
                  <span className="text-sm font-medium text-foreground">PKR {subtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Delivery</span>
                  <span className="text-sm font-medium text-foreground">{!totals ? '…' : totals.shipping === 0 ? 'Free' : `PKR ${totals.shipping.toLocaleString()}`}</span>
                </div>
                {totals && totals.tax > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Tax</span>
                    <span className="text-sm font-medium text-foreground">PKR {totals.tax.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-3 border-t border-muted/50">
                  <span className="text-foreground font-medium">Total</span>
                  <span className="text-xl font-heading text-foreground font-bold">{totals ? `PKR ${totals.total.toLocaleString()}` : '…'}</span>
                </div>
              </div>

              {hasUnavailableItems && (
                <p className="text-xs text-red-600 mb-3 text-center">
                  Remove the unavailable item above to check out.
                </p>
              )}

              <Button
                onClick={handleCheckout}
                disabled={hasUnavailableItems}
                aria-disabled={hasUnavailableItems}
                className="w-full mb-2 min-h-[48px] text-base font-semibold bg-gold hover:bg-gold/90 text-black shadow-md shadow-gold/20 disabled:opacity-50 disabled:pointer-events-none"
              >
                Checkout
              </Button>
              <Button onClick={() => setIsCartOpen(false)} variant="ghost" className="w-full min-h-[44px] text-foreground">Continue shopping</Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
