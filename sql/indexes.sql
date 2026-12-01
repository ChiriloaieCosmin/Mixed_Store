-- =====================================================================
-- Etapa 4: Indecsi pentru performanta (ruleaza DUPA schema.sql si fixtures.sql)
-- Permite compararea EXPLAIN ANALYZE inainte si dupa indexare.
-- =====================================================================

-- 1. Filtrare si sortare rapida a vanzarilor dupa data
CREATE INDEX IF NOT EXISTS idx_sales_sold_at
    ON sales (sold_at DESC);

-- 2. Agregarea rapida a creditelor pe client ("pe caiet")
CREATE INDEX IF NOT EXISTS idx_sales_customer_credit
    ON sales (customer_id)
    WHERE payment_method = 'credit' AND status = 'completed';

-- 3. Filtrare vanzari pe vanzator
CREATE INDEX IF NOT EXISTS idx_sales_user_id
    ON sales (user_id);

-- 4. Join-uri pe liniile de vanzare (bon -> produse si produs -> vanzari)
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id
    ON sale_items (sale_id);

CREATE INDEX IF NOT EXISTS idx_sale_items_product_id
    ON sale_items (product_id);

-- 5. Cautare si filtrare produse pe categorie / stoc minim
CREATE INDEX IF NOT EXISTS idx_products_category_id
    ON products (category_id);

CREATE INDEX IF NOT EXISTS idx_products_active_low_stock
    ON products (stock, min_stock)
    WHERE is_active = TRUE;

-- 6. Istoric plati credit pe client
CREATE INDEX IF NOT EXISTS idx_credit_payments_customer_id
    ON credit_payments (customer_id, paid_at DESC);

-- 7. Istoric receptii de marfa pe produs si data
CREATE INDEX IF NOT EXISTS idx_stock_receipts_product_id
    ON stock_receipts (product_id);

CREATE INDEX IF NOT EXISTS idx_stock_receipts_received_at
    ON stock_receipts (received_at DESC);

ANALYZE;
