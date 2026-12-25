"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { META_CURRENCY, metaTrack } from "@/lib/meta-client";
import { getStoredAttribution } from "@/lib/meta-attribution";
import ProductImageFallback from "@/components/ProductImageFallback";
import { useOrderTotals } from "@/hooks/useOrderTotals";

export default function CheckoutPage() {
  const { items, subtotal, clearCart, ready } = useCart();
  const { user } = useAuth();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState(1);
  const initiateCheckoutTracked = useRef(false);
  const attempt = useRef<{ content: string; key: string } | null>(null);

  // Delivery is a separate line item; product prices stay untouched.
  const totals = useOrderTotals(subtotal);

  useEffect(() => {
    if (initiateCheckoutTracked.current || items.length === 0) return;
    initiateCheckoutTracked.current = true;
    metaTrack("InitiateCheckout", {
      currency: META_CURRENCY,
      value: Math.round(subtotal * 100) / 100,
      num_items: items.reduce((sum, item) => sum + item.quantity, 0),
      contents: items.map((item) => ({
        id: item.id,
        quantity: item.quantity,
        item_price: item.price,
      })),
    });
  }, [items, subtotal]);

  const [formData, setFormData] = useState({
    email: user?.email || "",
    firstName: "",
    lastName: "",
    address1: "",
    address2: "",
    city: "",
    state: "",
    zipCode: "",
    country: "PK",
    phone: "",
    paymentMethod: "cod",
  });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (step < 3) {
      setStep(step + 1);
      window.scrollTo({ top: 0 });
      return;
    }

    setLoading(true);
    setError("");

    try {
      const shippingAddress = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        address1: formData.address1,
        address2: formData.address2,
        city: formData.city,
        state: formData.state,
        zipCode: formData.zipCode,
        country: formData.country,
        phone: formData.phone,
        email: formData.email,
      };

      // Pressing the button again for the same bag and address reuses the key,
      // so the server can never create the order twice.
      const content = JSON.stringify([
        items.map((item) => [item.id, item.size, item.quantity]),
        shippingAddress,
      ]);
      if (attempt.current?.content !== content) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        const key = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
        attempt.current = { content, key };
      }

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": attempt.current.key,
        },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          items,
          shippingAddress,
          paymentMethod: formData.paymentMethod,
          attribution: getStoredAttribution(),
        }),
      });

      const data = await res.json();

      if (data.success) {
        // Same event_id as the server-side Conversions API event so Meta
        // counts this Purchase once, not twice.
        metaTrack(
          "Purchase",
          {
            currency: META_CURRENCY,
            value: data.order.total,
            order_id: data.order.orderNumber,
            num_items: items.reduce((sum, item) => sum + item.quantity, 0),
            content_type: "product",
            contents: items.map((item) => ({
              id: item.id,
              quantity: item.quantity,
              item_price: item.price,
            })),
          },
          data.order.orderNumber
        );
        attempt.current = null;
        clearCart();
        router.push(`/track?order=${data.order.orderNumber}`);
      } else {
        setError(data.message || "Failed to place order");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Avoid flashing "empty" before the saved cart is read.
  if (!ready) return <div className="min-h-screen bg-white" />;

  if (items.length === 0) {
    return (
      <div className="py-16 md:pt-32 md:pb-24 text-center bg-background">
        <div className="container-custom">
          <h1 className="text-4xl font-serif text-foreground mb-4">Your Cart is Empty</h1>
          <p className="text-muted-foreground mb-8">Add some products to your cart before checking out.</p>
          <Link href="/shop" className="btn-primary">
            Shop Now
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white">
      <div className="bg-background border-b border-border py-5 md:py-12">
        <div className="container-custom">
          <h1 className="text-3xl md:text-4xl font-serif text-foreground mb-1 md:mb-2">Checkout</h1>
          <p className="text-muted-foreground">
            <Link href="/" className="hover:text-foreground">Home</Link> / Checkout
          </p>
        </div>
      </div>

      <div className="container-custom py-6 md:py-12">
        {/* Steps */}
        <div className="flex items-start justify-center mb-6 md:mb-12">
          {[
            { num: 1, label: "Shipping" },
            { num: 2, label: "Payment" },
            { num: 3, label: "Review" },
          ].map((s, i) => (
            <React.Fragment key={s.num}>
              <div className="flex w-16 flex-col items-center gap-1.5" aria-current={step === s.num ? "step" : undefined}>
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-medium text-sm ${
                  step >= s.num
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {step > s.num ? "✓" : s.num}
              </div>
              <span className={`text-xs ${step === s.num ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                {s.label}
              </span>
              </div>
              {i < 2 && (
                <div className={`mt-5 w-8 md:w-24 h-0.5 ${step > s.num ? "bg-foreground" : "bg-muted"}`} />
              )}
            </React.Fragment>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-12">
          {/* Form */}
          <div className="lg:col-span-2">
            <form onSubmit={handleSubmit}>
              {error && (
                <div className="bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-lg mb-6 text-sm">
                  {error}
                </div>
              )}

              {step === 1 && (
                <div className="space-y-6 md:bg-card md:p-8">
                  <h2 className="text-xl font-semibold text-foreground mb-6">Shipping Information</h2>
                  
                  <div className="space-y-2">
                    <label htmlFor="checkout-email" className="text-sm font-medium text-foreground">Email</label>
                    <Input
                      id="checkout-email"
                      type="email"
                      name="email"
                      autoComplete="email"
                      required
                      value={formData.email}
                      onChange={handleInputChange}
                      placeholder="your@email.com"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label htmlFor="checkout-firstName" className="text-sm font-medium text-foreground">First Name</label>
                      <Input
                        id="checkout-firstName"
                        type="text"
                        name="firstName"
                        autoComplete="given-name"
                        required
                        value={formData.firstName}
                        onChange={handleInputChange}
                        placeholder="Ahmed"
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="checkout-lastName" className="text-sm font-medium text-foreground">Last Name</label>
                      <Input
                        id="checkout-lastName"
                        type="text"
                        name="lastName"
                        autoComplete="family-name"
                        required
                        value={formData.lastName}
                        onChange={handleInputChange}
                        placeholder="Khan"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="checkout-address1" className="text-sm font-medium text-foreground">Address</label>
                    <Input
                      id="checkout-address1"
                      type="text"
                      name="address1"
                      autoComplete="address-line1"
                      required
                      value={formData.address1}
                      onChange={handleInputChange}
                      placeholder="House/Street address"
                    />
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="checkout-address2" className="text-sm font-medium text-foreground">Apartment, suite, area (optional)</label>
                    <Input
                      id="checkout-address2"
                      type="text"
                      name="address2"
                      autoComplete="address-line2"
                      value={formData.address2}
                      onChange={handleInputChange}
                      placeholder="Sector, Block, Phase"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <label htmlFor="checkout-city" className="text-sm font-medium text-foreground">City</label>
                      <Input
                        id="checkout-city"
                        type="text"
                        name="city"
                        autoComplete="address-level2"
                        required
                        value={formData.city}
                        onChange={handleInputChange}
                        placeholder="Karachi, Lahore, Islamabad..."
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="checkout-state" className="text-sm font-medium text-foreground">Province / State</label>
                      <Input
                        id="checkout-state"
                        type="text"
                        name="state"
                        autoComplete="address-level1"
                        required
                        value={formData.state}
                        onChange={handleInputChange}
                        placeholder="Sindh, Punjab, etc."
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="checkout-zipCode" className="text-sm font-medium text-foreground">Postal Code</label>
                      <Input
                        id="checkout-zipCode"
                        type="text"
                        name="zipCode"
                        autoComplete="postal-code"
                        inputMode="numeric"
                        required
                        value={formData.zipCode}
                        onChange={handleInputChange}
                        placeholder="75500"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="checkout-phone" className="text-sm font-medium text-foreground">Phone Number</label>
                    <Input
                      id="checkout-phone"
                      type="tel"
                      name="phone"
                      autoComplete="tel"
                      required
                      value={formData.phone}
                      onChange={handleInputChange}
                      placeholder="03001234567"
                    />
                  </div>

                  <Button type="submit" className="w-full h-12 text-base font-semibold">
                    Continue to Payment
                  </Button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-6 md:bg-card md:p-8">
                  <h2 className="text-xl font-semibold text-foreground mb-6">Payment Method</h2>
                  
                  <div className="flex items-start gap-4 p-5 border-2 border-[#B6965D]/50 bg-[#B6965D]/5 rounded-lg">
                    <span className="text-3xl leading-none">💵</span>
                    <div>
                      <p className="font-semibold text-foreground text-lg">Cash on Delivery (COD)</p>
                      <p className="text-muted-foreground text-sm mt-1">
                        We accept Cash on Delivery. Pay cash when the courier delivers to your doorstep.
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <Button type="button" variant="outline" onClick={() => setStep(1)} className="h-12 px-6 text-base">
                      Back
                    </Button>
                    <Button type="submit" className="flex-1 h-12 text-base font-semibold">
                      Review Order
                    </Button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-6 md:bg-card md:p-8">
                  <h2 className="text-xl font-semibold text-foreground mb-6">Review Your Order</h2>
                  
                  <Card className="p-6">
                    <h3 className="font-medium text-foreground mb-3">Shipping Address</h3>
                    <p className="text-muted-foreground">
                      {formData.firstName} {formData.lastName}<br />
                      {formData.address1}{formData.address2 && `, ${formData.address2}`}<br />
                      {formData.city}, {formData.state} {formData.zipCode}<br />
                      {formData.phone}
                    </p>
                  </Card>

                  <Card className="p-6">
                    <h3 className="font-medium text-foreground mb-3">Payment Method</h3>
                    <p className="text-muted-foreground">
                      Cash on Delivery (COD)
                    </p>
                  </Card>

                  <Card className="p-6">
                    <h3 className="font-medium text-foreground mb-4">Order Items</h3>
                    <div className="space-y-4">
                      {items.map((item) => (
                        <div key={`${item.id}-${item.size}`} className="flex gap-4 items-center">
                          <div className="relative w-16 h-20 bg-muted flex-shrink-0">
                            {item.image ? <Image src={item.image} alt={item.name} fill sizes="64px" className="object-cover" /> : <ProductImageFallback />}
                          </div>
                          <div className="flex-1">
                            <h4 className="text-foreground font-medium">{item.name}</h4>
                            <p className="text-muted-foreground text-sm">{item.size} × {item.quantity}</p>
                          </div>
                          <p className="text-foreground font-medium">PKR {(item.price * item.quantity).toLocaleString()}</p>
                        </div>
                      ))}
                    </div>
                  </Card>

                  <div className="flex gap-4">
                    <Button type="button" variant="outline" onClick={() => setStep(2)} className="h-12 px-6 text-base">
                      Back
                    </Button>
                    <Button type="submit" disabled={loading} className="flex-1 h-12 text-base font-semibold">
                      {loading ? "Placing Order..." : "Place Order"}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </div>

          {/* Order Summary */}
          <div className="lg:col-span-1">
            <Card className="p-5 md:p-6 lg:sticky lg:top-24">
              <h2 className="text-lg font-semibold text-foreground mb-6">Order Summary</h2>
              
              <div className="space-y-4 mb-6 max-h-64 overflow-y-auto pt-2 pr-2">
                {items.map((item) => (
                  <div key={`${item.id}-${item.size}`} className="flex gap-4">
                    <div className="relative w-14 h-16 bg-muted flex-shrink-0">
                      {item.image ? <Image src={item.image} alt={item.name} fill sizes="64px" className="object-cover" /> : <ProductImageFallback />}
                      <span className="absolute -top-2 -right-2 w-5 h-5 bg-foreground text-background text-xs font-semibold rounded-full flex items-center justify-center">
                        {item.quantity}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-foreground text-sm font-medium truncate">{item.name}</h4>
                      <p className="text-muted-foreground text-xs">{item.size}</p>
                    </div>
                    <p className="text-foreground text-sm font-medium">PKR {(item.price * item.quantity).toLocaleString()}</p>
                  </div>
                ))}
              </div>

              <div className="border-t border-border pt-4 space-y-3">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span>PKR {subtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Delivery</span>
                  <span className="text-foreground font-medium">{!totals ? "…" : totals.shipping === 0 ? "Free" : `PKR ${totals.shipping.toLocaleString()}`}</span>
                </div>
                {totals && totals.tax > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Tax</span>
                    <span>PKR {totals.tax.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between text-foreground font-semibold text-lg pt-3 border-t border-border">
                  <span>Total</span>
                  <span>{totals ? `PKR ${totals.total.toLocaleString()}` : "…"}</span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
