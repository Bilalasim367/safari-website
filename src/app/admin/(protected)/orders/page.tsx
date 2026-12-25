"use client";

import React, { useState, useEffect } from "react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import AdminPager from "@/components/admin/AdminPager";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

interface OrderItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  size: string;
  image?: string;
}

interface ShippingAddress {
  firstName: string;
  lastName: string;
  address1: string;
  address2?: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  phone: string;
}

interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  items: OrderItem[];
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  status: string;
  paymentStatus: string;
  trackingNumber?: string | null;
  shippedAt?: string | null;
  shippingAddress: ShippingAddress;
  createdAt: string;
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [trackingInput, setTrackingInput] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [reloadKey, setReloadKey] = useState(0);
  const debouncedSearch = useDebouncedValue(searchTerm);
  const totalOrders = Object.values(statusCounts).reduce((sum, n) => sum + n, 0);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page) });
    if (debouncedSearch) params.set("q", debouncedSearch);
    if (statusFilter) params.set("status", statusFilter);

    (async () => {
      try {
        const res = await fetch(`/api/admin/orders?${params}`, { signal: controller.signal });
        const data = await res.json();
        if (!data.success) throw new Error(data.message || "Failed to load");
        setOrders(data.orders);
        setTotalPages(data.totalPages);
        setStatusCounts(data.statusCounts);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("Error fetching orders:", err);
        toast.error("Could not load orders. Please try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [page, debouncedSearch, statusFilter, reloadKey]);

  const openOrder = (order: Order) => {
    setTrackingInput(order.trackingNumber || "");
    setSelectedOrder(order);
  };

  const updateOrderStatus = async (id: string, status: string | null) => {
    if (!status) return;
    try {
      const body: Record<string, unknown> = { id, status };
      if (status === 'shipped' && trackingInput) {
        body.trackingNumber = trackingInput;
      }
      const res = await fetch('/api/admin/orders', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        const updatedOrder: Partial<Order> = { status };
        if (status === 'shipped' && trackingInput) {
          updatedOrder.trackingNumber = trackingInput;
        }
        setOrders(orders.map(o => o.id === id ? { ...o, ...updatedOrder } : o));
        if (selectedOrder && selectedOrder.id === id) {
          setSelectedOrder({ ...selectedOrder, ...updatedOrder });
        }
        setReloadKey((key) => key + 1);
      } else {
        toast.error(data.message || 'Could not update this order');
      }
    } catch (err) {
      console.error('Error updating order:', err);
    }
  };

  const updatePaymentStatus = async (id: string, paymentStatus: string) => {
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, paymentStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setOrders(orders.map(o => o.id === id ? { ...o, paymentStatus } : o));
        if (selectedOrder && selectedOrder.id === id) {
          setSelectedOrder({ ...selectedOrder, paymentStatus });
        }
      } else {
        toast.error(data.message || 'Could not update this order');
      }
    } catch (err) {
      console.error('Error updating payment status:', err);
    }
  };

  const statusOptions = ["pending", "processing", "shipped", "delivered", "cancelled"];

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-2 border-black border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-serif font-bold">Orders</h1>
          <p className="text-muted-foreground mt-1">{totalOrders} total orders</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {['pending', 'processing', 'delivered', 'cancelled'].map((status) => (
          <Card key={status} className="p-4">
            <p className="text-muted-foreground text-xs uppercase tracking-wide">{status}</p>
            <p className="text-2xl font-serif font-bold mt-1">
              {statusCounts[status] ?? 0}
            </p>
          </Card>
        ))}
      </div>

      <Card className="p-4 mb-6">
        <div className="flex gap-3">
          <Input
            type="text"
            placeholder="Search orders..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
            className="flex-1"
          />
          <Select
            value={statusFilter}
            onValueChange={(value) => { setStatusFilter(value || null); setPage(1); }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All Status</SelectItem>
              {statusOptions.map((s) => (
                <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3">
        {orders.map((order) => (
          <div 
            key={order.id} 
            className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow cursor-pointer"
            onClick={() => openOrder(order)}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-black">{order.orderNumber}</p>
                  <p className="text-gray-400 text-sm">{order.customerName}</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="font-medium text-black">PKR {order.total.toLocaleString()}</p>
                  <p className="text-gray-400 text-sm">{order.items.length} items</p>
                </div>
                <span className={`px-3 py-1 text-xs rounded-full capitalize ${
                  order.status === 'delivered' ? 'bg-green-100 text-green-700' :
                  order.status === 'processing' ? 'bg-blue-100 text-blue-700' :
                  order.status === 'shipped' ? 'bg-purple-100 text-purple-700' :
                  order.status === 'cancelled' ? 'bg-red-100 text-red-700' :
                  'bg-yellow-100 text-yellow-700'
                }`}>
                  {order.status}
                </span>
              </div>
            </div>
          </div>
        ))}
        
       {orders.length === 0 && (
         <div className="text-center py-12 bg-white rounded-xl border border-gray-100">
           <p className="text-muted-foreground">No orders found</p>
         </div>
       )}
       </div>

       <AdminPager page={page} totalPages={totalPages} onChange={setPage} />

       {selectedOrder && (
        <Dialog open={!!selectedOrder} onOpenChange={(open) => !open && setSelectedOrder(null)}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{selectedOrder.orderNumber}</DialogTitle>
              <p className="text-muted-foreground text-sm">{new Date(selectedOrder.createdAt).toLocaleDateString()}</p>
            </DialogHeader>

            <div className="space-y-5">
              <div className="space-y-3">
                <div className="flex gap-3 items-center">
                  <Select
                    value={selectedOrder.status}
                    onValueChange={(value) => updateOrderStatus(selectedOrder.id, value)}
                  >
                    <SelectTrigger className="flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {statusOptions.map((s) => (
                        <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex-1 space-y-1">
                    <label className="text-xs text-muted-foreground">Payment Status</label>
                    <Select
                      value={selectedOrder.paymentStatus}
                      onValueChange={(value) => updatePaymentStatus(selectedOrder.id, value ?? '')}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {['pending', 'paid', 'failed', 'refunded'].map((s) => (
                          <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Badge 
                    variant={selectedOrder.paymentStatus === 'paid' ? 'default' : 'secondary'}
                    className={selectedOrder.paymentStatus === 'paid' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}
                  >
                    {selectedOrder.paymentStatus}
                  </Badge>
                </div>

                <div className="flex gap-2 items-end">
                  <div className="flex-1 space-y-1">
                    <label className="text-xs text-muted-foreground">Tracking Number</label>
                    <Input
                      type="text"
                      value={trackingInput}
                      onChange={(e) => setTrackingInput(e.target.value)}
                      placeholder="e.g. 1Z999AA10123456784"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => updateOrderStatus(selectedOrder.id, selectedOrder.status)}
                    disabled={!trackingInput}
                  >
                    Save
                  </Button>
                </div>

              </div>

              <div className="bg-muted rounded-xl p-4">
                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-2">Customer</p>
                <p className="font-medium">{selectedOrder.customerName}</p>
                <p className="text-muted-foreground text-sm">{selectedOrder.customerEmail}</p>
              </div>

              <div className="bg-muted rounded-xl p-4">
                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-2">Shipping Address</p>
                <p className="text-foreground">{selectedOrder.shippingAddress?.firstName} {selectedOrder.shippingAddress?.lastName}</p>
                <p className="text-muted-foreground text-sm">{selectedOrder.shippingAddress?.address1}</p>
                <p className="text-muted-foreground text-sm">{selectedOrder.shippingAddress?.city}, {selectedOrder.shippingAddress?.state} {selectedOrder.shippingAddress?.zipCode}</p>
              </div>

              <div className="space-y-2">
                <p className="text-muted-foreground text-xs uppercase tracking-wide">Items</p>
                {selectedOrder.items.map((item, i) => (
                  <div key={i} className="flex justify-between py-2 border-b border-muted last:border-0">
                    <span className="text-foreground">{item.name} ({item.size}) x{item.quantity}</span>
                    <span className="font-medium">PKR {(item.price * item.quantity).toLocaleString()}</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-muted">
                <div className="flex justify-between text-muted-foreground text-sm">
                  <span>Subtotal</span>
                  <span>PKR {selectedOrder.subtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-muted-foreground text-sm">
                  <span>Shipping</span>
                  <span>{selectedOrder.shipping === 0 ? 'Free' : `PKR ${selectedOrder.shipping.toLocaleString()}`}</span>
                </div>
                <div className="flex justify-between text-muted-foreground text-sm">
                  <span>Tax</span>
                  <span>PKR {selectedOrder.tax.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-medium text-lg mt-2">
                  <span>Total</span>
                  <span>PKR {selectedOrder.total.toLocaleString()}</span>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
