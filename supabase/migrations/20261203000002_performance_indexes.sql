-- MedFlow: indexes for the queries the app runs most often.
-- Safe to run more than once. Not applied automatically: run it in the
-- Supabase SQL Editor when you are ready (after 20261203000001).

-- Orders list, dashboard and reports filter by business and date or status.
create index if not exists orders_business_date_idx   on public.orders (business_id, order_date desc);
create index if not exists orders_business_status_idx on public.orders (business_id, order_status);
create index if not exists orders_customer_idx        on public.orders (customer_id);

-- Payments are summed per order (record payment) and per business by date (reports, dashboard).
create index if not exists payments_order_idx         on public.payments (order_id);
create index if not exists payments_business_date_idx on public.payments (business_id, payment_date);
create index if not exists payments_customer_idx      on public.payments (customer_id);

-- Customer and product lists show active rows for one business.
create index if not exists customers_business_status_idx on public.customers (business_id, status);
create index if not exists products_business_active_idx  on public.products (business_id, is_active);

-- Special prices are loaded per customer.
create index if not exists customer_special_prices_customer_idx on public.customer_special_prices (customer_id);

analyze public.orders, public.payments, public.customers, public.products;
