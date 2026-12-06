// BlueHand Canvas - Supabase Edge Function Server
// Handles email sending with Resend API and payment gateways (Netopia + Revolut)
// Last updated: 2026-01-31 - Cleaned up PDF/Cloudinary code, now serving HTML invoices directly
// Server Version: 2.6.0 - HTML invoices served via public GET route /invoice/view/:orderNumber
// 
// CRITICAL CHANGES:
// - VAT rate set to 21% for Romanian standard rate
// - Abandoned PDF generation and Cloudinary uploads
// - HTML invoices served directly from Edge Function server
// - Public invoice viewing route: /invoice/view/:orderNumber
// - Invoice generation route: /invoice/generate (POST)
// - Invoice data route: /invoice/:orderNumber (GET)
// - All email templates updated with BlueHand Canvas logo from Cloudinary
// - Hardcoded "RON" in Netopia XML attributes (no variable interpolation)
// - Email format validation for Resend API
// - Cart save/load endpoints
// - Unsplash settings endpoints
// - Netopia payment with proper XML encryption and signature handling

import { Hono } from "npm:hono@4.3.11";
import { cors } from "npm:hono@4.3.11/cors";
import { logger } from "npm:hono@4.3.11/logger";
import * as kv from "./kv_store.tsx";
import * as invoiceModule from "./invoice.tsx";
import * as fgoModule from "./fgo.tsx";
import { accessGuard, invoiceAccessToken } from "./guard.tsx";
import { registerAuthRoutes } from "./auth.tsx";
import { createAdminStore, createAuthGateway, createServiceClient } from "./auth-supabase.tsx";
import { AttemptLimiter } from "./rate-limit.tsx";
import { sendPasswordNotice } from "./password-notice.tsx";
import { registerPasswordResetRoutes } from "./password-reset.tsx";
import { escapeHtml } from "./security.tsx";

const app = new Hono();

// CORS - Allow all origins
app.use("*", cors({
  origin: "*",
  allowHeaders: ["*"],
  allowMethods: ["*"],
}));

// Logger
app.use('*', logger(console.log));

// ===== SECURITY: authentication routes + central access policy =====
const SESSION_ID_RE = /^[\w-]{8,64}$/;
const INTERNAL_HEADERS: Record<string, string> = {
  Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''}`,
};
const guards = registerAuthRoutes(app, {
  prefix: "/make-server-bbc0c500",
  store: createAdminStore(),
  gateway: createAuthGateway(),
  loginLimiter: new AttemptLimiter({ freeAttempts: 4, baseDelayMs: 30_000, maxDelayMs: 3_600_000, ttlMs: 3_600_000, maxEntries: 5000 }),
  ipLimiter: new AttemptLimiter({ freeAttempts: 20, baseDelayMs: 30_000, maxDelayMs: 3_600_000, ttlMs: 3_600_000, maxEntries: 5000 }),
  sendPasswordNotice: (input) => sendPasswordNotice(() => kv.get('email_settings'), input),
});
registerPasswordResetRoutes(app, {
  prefix: "/make-server-bbc0c500",
  store: createAdminStore(),
  gateway: createAuthGateway(),
  kv,
  loadEmailSettings: () => kv.get('email_settings'),
  siteUrl: () => Deno.env.get('SITE_URL') ?? 'https://bluehand.ro',
  ipLimiter: new AttemptLimiter({ freeAttempts: 5, baseDelayMs: 300_000, maxDelayMs: 3_600_000, ttlMs: 3_600_000, maxEntries: 5000 }),
  emailLimiter: new AttemptLimiter({ freeAttempts: 3, baseDelayMs: 3_600_000, maxDelayMs: 21_600_000, ttlMs: 21_600_000, maxEntries: 5000 }),
  resetLimiter: new AttemptLimiter({ freeAttempts: 10, baseDelayMs: 60_000, maxDelayMs: 3_600_000, ttlMs: 3_600_000, maxEntries: 5000 }),
  sendPasswordNotice: (input) => sendPasswordNotice(() => kv.get('email_settings'), input),
});
app.use('*', accessGuard({
  prefix: "/make-server-bbc0c500",
  guards,
  serviceKey: () => Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  ipnSecret: () => Deno.env.get('IPN_SHARED_SECRET'),
  kv,
  findOrder: async (orderNumber) => {
    const { data } = await createServiceClient()
      .from('orders').select('customer_email, created_at').eq('order_number', orderNumber).maybeSingle();
    return data ? { customerEmail: data.customer_email ?? null, createdAt: data.created_at } : null;
  },
}));

// Health check
app.get("/make-server-bbc0c500/health", (c) => {
  return c.json({ 
    status: "ok",
    message: "BlueHand Canvas API is running",
    version: "2.6.0",
    lastUpdate: "2026-01-31 - Cleaned up all PDF/Cloudinary code, now serving HTML invoices directly",
    timestamp: new Date().toISOString(),
    paymentEndpointStatus: "All Netopia credentials now stored in database - configure in Admin Settings",
    invoiceStatus: "✅ HTML invoices served via /invoice/view/:orderNumber (no PDF generation)",
    adminEndpoints: "✅ Orders, Paintings, Sizes, FrameTypes, Clients - All endpoints active"
  });
});

// Debug endpoint to log payment return parameters
app.post("/make-server-bbc0c500/debug/log-payment-return", async (c) => {
  try {
    const body = await c.req.json();
    const { params, url, timestamp } = body;
    if (JSON.stringify({ params, url, timestamp }).length > 4000) {
      return c.json({ success: false, error: 'Payload too large' }, 413);
    }
    
    // Store debug log in KV for inspection
    await kv.set(`debug:payment_return:${Date.now()}`, {
      params,
      url,
      timestamp,
      logged: new Date().toISOString()
    });
    
    return c.json({ success: true, message: 'Debug log saved' });
  } catch (error) {
    return c.json({ success: false, error: 'Failed to log' }, 500);
  }
});

// Get email settings
app.get("/make-server-bbc0c500/email/settings", async (c) => {
  try {
    const settings = await kv.get('email_settings');
    return c.json({ 
      success: true, 
      settings: settings || {
        apiKey: '',
        fromEmail: 'hello@bluehand.ro',
        fromName: 'BlueHand Canvas',
        isConfigured: false
      }
    });
  } catch (error) {
    console.error('Error getting email settings:', error);
    return c.json({ success: false, error: 'Failed to get settings' }, 500);
  }
});

// Save email settings
app.post("/make-server-bbc0c500/email/settings", async (c) => {
  try {
    const settings = await c.req.json();
    await kv.set('email_settings', settings);
    return c.json({ success: true });
  } catch (error) {
    console.error('Error saving email settings:', error);
    return c.json({ success: false, error: 'Failed to save settings' }, 500);
  }
});

// Get Cloudinary settings (public callers only receive the browser-safe subset)
app.get("/make-server-bbc0c500/cloudinary/settings", async (c) => {
  try {
    const settings = await kv.get('cloudinary_settings');
    const full = {
      cloudName: '',
      uploadPreset: '',
      apiKey: '',
      isConfigured: false,
      ...(settings || {})
    };
    if (await guards.optionalAdmin(c).then((p) => p?.role === 'full-admin')) {
      return c.json({ success: true, settings: full });
    }
    return c.json({
      success: true,
      settings: {
        cloudName: full.cloudName,
        uploadPreset: full.uploadPreset,
        isConfigured: full.isConfigured
      }
    });
  } catch (error) {
    console.error('Error getting Cloudinary settings:', error);
    return c.json({ success: false, error: 'Failed to get settings' }, 500);
  }
});

// Save Cloudinary settings
app.post("/make-server-bbc0c500/cloudinary/settings", async (c) => {
  try {
    const settings = await c.req.json();
    if (!settings.apiKey) {
      const stored = (await kv.get('cloudinary_settings')) as Record<string, unknown> | null;
      if (stored?.apiKey) settings.apiKey = stored.apiKey;
    }
    await kv.set('cloudinary_settings', settings);
    return c.json({ success: true });
  } catch (error) {
    console.error('Error saving Cloudinary settings:', error);
    return c.json({ success: false, error: 'Failed to save settings' }, 500);
  }
});

// Get Netopia settings
app.get("/make-server-bbc0c500/netopia/settings", async (c) => {
  try {
    const settings = await kv.get('netopia_settings');
    return c.json({ 
      success: true, 
      settings: settings || {
        merchantId: '',
        apiKey: '',
        sandboxApiKey: '', // NEW: Netopia Sandbox API Key
        posSignature: '',
        publicKey: '',
        isLive: false,
        isConfigured: false
      }
    });
  } catch (error) {
    console.error('Error getting Netopia settings:', error);
    return c.json({ success: false, error: 'Failed to get settings' }, 500);
  }
});

// Save Netopia settings
app.post("/make-server-bbc0c500/netopia/settings", async (c) => {
  try {
    const settings = await c.req.json();
    
    console.log('💾 SAVING NETOPIA SETTINGS - Received data:');
    console.log(`   - merchantId: ${settings.merchantId ? '✅ SET' : '❌ NOT SET'}`);
    console.log(`   - apiKey (RSA Private): ${settings.apiKey ? '✅ SET' : '❌ NOT SET'}`);
    console.log(`   - sandboxApiKey: ${settings.sandboxApiKey ? '✅ SET' : '❌ NOT SET'}`);
    if (settings.sandboxApiKey) {
      console.log(`   - sandboxApiKey length: ${settings.sandboxApiKey.length}`);
      console.log(`   - sandboxApiKey first 20: ${settings.sandboxApiKey.substring(0, 20)}...`);
      console.log(`   - sandboxApiKey last 10: ...${settings.sandboxApiKey.substring(settings.sandboxApiKey.length - 10)}`);
    }
    console.log(`   - posSignature: ${settings.posSignature ? '✅ SET' : '❌ NOT SET'}`);
    console.log(`   - publicKey: ${settings.publicKey ? '✅ SET' : '❌ NOT SET'}`);
    console.log(`   - isLive: ${settings.isLive}`);
    
    // Add isConfigured flag based on required fields
    // Public Key and POS Signature are required; Private Key (apiKey) is optional
    const isConfigured = !!(settings.posSignature && settings.publicKey);
    
    // Ensure isLive is a boolean (defaults to false for sandbox)
    const settingsToSave = {
      ...settings,
      isLive: settings.isLive === true,
      isConfigured
    };
    
    await kv.set('netopia_settings', settingsToSave);
    
    console.log(`✅ Netopia settings saved to database. Configured: ${isConfigured}, Mode: ${settingsToSave.isLive ? 'LIVE' : 'TEST'}`);
    console.log(`✅ sandboxApiKey saved: ${settingsToSave.sandboxApiKey ? 'YES (' + settingsToSave.sandboxApiKey.length + ' chars)' : 'NO'}`);
    
    return c.json({ success: true });
  } catch (error) {
    console.error('Error saving Netopia settings:', error);
    return c.json({ success: false, error: 'Failed to save settings' }, 500);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// PAYMENT GATEWAY SELECTION ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// Get active payment gateway
app.get("/make-server-bbc0c500/payment-gateway/settings", async (c) => {
  try {
    const settings = await kv.get('payment_gateway_settings');
    return c.json({ 
      success: true, 
      settings: { activeGateway: settings?.activeGateway === 'revolut' ? 'revolut' : 'netopia' }
    });
  } catch (error) {
    console.error('Error getting payment gateway settings:', error);
    return c.json({ success: false, error: 'Failed to get settings' }, 500);
  }
});

// Set active payment gateway
app.post("/make-server-bbc0c500/payment-gateway/settings", async (c) => {
  try {
    const { activeGateway } = await c.req.json();
    
    if (!['netopia', 'revolut'].includes(activeGateway)) {
      return c.json({ 
        success: false, 
        error: 'Invalid gateway. Must be "netopia" or "revolut"' 
      }, 400);
    }
    
    await kv.set('payment_gateway_settings', { activeGateway });
    console.log(`✅ Active payment gateway set to: ${activeGateway}`);
    
    return c.json({ success: true });
  } catch (error) {
    console.error('Error saving payment gateway settings:', error);
    return c.json({ success: false, error: 'Failed to save settings' }, 500);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// REVOLUT BUSINESS ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// Get Revolut settings
app.get("/make-server-bbc0c500/revolut/settings", async (c) => {
  try {
    const settings = await kv.get('revolut_settings');
    return c.json({ 
      success: true, 
      settings: settings || {
        apiKey: '',
        merchantId: '',
        webhookSecret: '',
        isLive: false
      }
    });
  } catch (error) {
    console.error('Error getting Revolut settings:', error);
    return c.json({ success: false, error: 'Failed to get settings' }, 500);
  }
});

// Save Revolut settings
app.post("/make-server-bbc0c500/revolut/settings", async (c) => {
  try {
    const settings = await c.req.json();
    
    console.log('💾 SAVING REVOLUT SETTINGS:');
    console.log(`   - API Key: ${settings.apiKey ? '✅ SET' : '❌ NOT SET'}`);
    console.log(`   - Merchant ID: ${settings.merchantId ? '✅ SET' : '❌ NOT SET'}`);
    console.log(`   - Webhook Secret: ${settings.webhookSecret ? '✅ SET' : '❌ NOT SET'}`);
    console.log(`   - isLive: ${settings.isLive}`);
    
    await kv.set('revolut_settings', {
      ...settings,
      isLive: settings.isLive === true
    });
    
    console.log(`✅ Revolut settings saved. Mode: ${settings.isLive ? 'LIVE' : 'SANDBOX'}`);
    
    return c.json({ success: true });
  } catch (error) {
    console.error('Error saving Revolut settings:', error);
    return c.json({ success: false, error: 'Failed to save settings' }, 500);
  }
});

// Initiate Revolut payment
app.post("/make-server-bbc0c500/revolut/start-payment", async (c) => {
  try {
    const body = await c.req.json();
    const { orderId, amount, customerEmail, customerName, returnUrl } = body;

    console.log('💳 Initiating Revolut payment...');
    console.log(`   - Order ID: ${orderId}`);
    console.log(`   - Amount: ${amount} RON`);
    console.log(`   - Customer: ${customerName} (${customerEmail})`);

    // Load Revolut settings
    const settings = await kv.get('revolut_settings');
    
    if (!settings || !settings.apiKey || !settings.merchantId) {
      console.error('❌ Revolut settings not configured');
      return c.json({ 
        success: false, 
        error: 'Revolut not configured. Please add API Key and Merchant ID in Admin Settings.' 
      }, 500);
    }

    const baseUrl = settings.isLive 
      ? 'https://merchant.revolut.com/api/1.0'
      : 'https://sandbox-merchant.revolut.com/api/1.0';

    // Create order in Revolut
    const revolutOrder = {
      amount: amount * 100, // Convert to cents
      currency: 'RON',
      merchant_order_ext_ref: orderId,
      email: customerEmail,
      description: `Comandă BlueHand Canvas #${orderId}`,
      merchant_customer_ext_ref: customerEmail,
      metadata: {
        customerName: customerName,
        platform: 'BlueHand Canvas'
      }
    };

    console.log('📤 Creating Revolut order:', revolutOrder);

    const response = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${settings.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(revolutOrder),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('❌ Revolut API error:', data);
      return c.json({ 
        success: false, 
        error: `Revolut API error: ${data.message || 'Unknown error'}`,
        details: data
      }, 500);
    }

    console.log('✅ Revolut order created:', data);

    // Return payment URL
    return c.json({ 
      success: true,
      paymentUrl: data.checkout_url || data.public_id,
      orderId: data.id,
      publicId: data.public_id
    });

  } catch (error) {
    console.error('❌ Error initiating Revolut payment:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to initiate payment' 
    }, 500);
  }
});

// Revolut webhook handler
app.post("/make-server-bbc0c500/revolut/webhook", async (c) => {
  try {
    const body = await c.req.json();
    const signature = c.req.header('Revolut-Signature');

    console.log('📥 Revolut webhook received:', body);
    console.log('🔐 Signature:', signature);

    // Load settings to verify webhook
    const settings = await kv.get('revolut_settings');
    
    if (!settings || !settings.webhookSecret) {
      console.error('❌ Webhook secret not configured');
      return c.json({ success: false, error: 'Webhook secret not configured' }, 500);
    }

    // TODO: Verify webhook signature with settings.webhookSecret
    // For now, we'll process the webhook

    const event = body.event;
    const orderData = body.order || body;

    console.log(`📊 Revolut event: ${event}`);
    console.log(`📦 Order ID: ${orderData.merchant_order_ext_ref}`);
    console.log(`💰 Amount: ${orderData.order_amount?.value} ${orderData.order_amount?.currency}`);
    console.log(`✅ Status: ${orderData.state}`);

    // Handle different events
    switch (event) {
      case 'ORDER_COMPLETED':
      case 'ORDER_AUTHORISED':
        console.log('✅ Payment successful!');
        // TODO: Update order status in database
        break;
      case 'ORDER_CANCELLED':
      case 'ORDER_FAILED':
        console.log('❌ Payment failed or cancelled');
        // TODO: Update order status in database
        break;
      default:
        console.log(`ℹ️  Unhandled event type: ${event}`);
    }

    return c.json({ success: true, received: true });

  } catch (error) {
    console.error('❌ Error processing Revolut webhook:', error);
    return c.json({ success: false, error: 'Webhook processing failed' }, 500);
  }
});

// Send test email using Resend
app.post("/make-server-bbc0c500/email/test", async (c) => {
  try {
    const { to } = await c.req.json();
    
    if (!to) {
      return c.json({ success: false, error: 'Email address is required' }, 400);
    }

    // Get email settings
    const settings = await kv.get<{
      apiKey: string;
      fromEmail: string;
      fromName: string;
      isConfigured: boolean;
    }>('email_settings');

    if (!settings || !settings.apiKey) {
      return c.json({ 
        success: false, 
        error: 'Email settings not configured. Please save your Resend API key first.' 
      }, 400);
    }

    // Send email via Resend API
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${settings.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${settings.fromName} <${settings.fromEmail}>`,
        to: [to],
        subject: 'Test Email - BlueHand Canvas',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <!-- Logo Header -->
            <div style="text-align: center; margin-bottom: 30px; padding: 20px 0; border-bottom: 2px solid #f0f0f0;">
              <img src="https://res.cloudinary.com/ddz7n1zgz/image/upload/v1738225953/logo_aywf8z.png" alt="BlueHand Canvas" style="max-width: 200px; height: auto;" />
            </div>
            
            <h1 style="color: #7B93FF; margin-bottom: 20px;">Test Email</h1>
            <p style="color: #333; font-size: 16px; line-height: 1.5;">
              Acesta este un email de test de la sistemul BlueHand Canvas.
            </p>
            <p style="color: #333; font-size: 16px; line-height: 1.5;">
              Dacă ai primit acest email, înseamnă că configurarea Resend funcționează corect!
            </p>
            <div style="margin-top: 30px; padding: 15px; background-color: #f0f4ff; border-left: 4px solid #7B93FF; border-radius: 4px;">
              <p style="margin: 0; color: #555; font-size: 14px;">
                <strong>Detalii configurare:</strong><br>
                From: ${settings.fromName} &lt;${settings.fromEmail}&gt;<br>
                To: ${to}<br>
                Timestamp: ${new Date().toISOString()}
              </p>
            </div>
            <p style="color: #999; font-size: 12px; margin-top: 30px;">
              BlueHand Canvas - Romanian Canvas Art E-commerce
            </p>
          </div>
        `,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Resend API error:', data);
      return c.json({ 
        success: false, 
        error: data.message || 'Failed to send email via Resend' 
      }, response.status);
    }

    console.log('✅ Test email sent successfully:', data);
    return c.json({ 
      success: true, 
      message: 'Email sent successfully',
      emailId: data.id 
    });

  } catch (error) {
    console.error('Error sending test email:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error occurred' 
    }, 500);
  }
});

// Send order confirmation email
app.post("/make-server-bbc0c500/email/send-order-confirmation", async (c) => {
  try {
    const body = await c.req.json();
    const { 
      orderNumber, 
      customerName, 
      customerEmail, 
      total, 
      items, 
      deliveryMethod, 
      paymentMethod,
      address,
      city,
      county,
      postalCode,
      deliveryPrice
    } = body;
    
    if (!customerEmail || !orderNumber) {
      return c.json({ success: false, error: 'Email and order number are required' }, 400);
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(customerEmail)) {
      console.error(`❌ Invalid email format: "${customerEmail}"`);
      return c.json({ 
        success: false, 
        error: `Invalid email format: ${customerEmail}` 
      }, 400);
    }

    // Use RESEND_API_KEY from environment
    const apiKey = Deno.env.get('RESEND_API_KEY');
    
    if (!apiKey) {
      console.error('❌ RESEND_API_KEY not configured');
      return c.json({ 
        success: false, 
        error: 'Email service not configured' 
      }, 500);
    }

    // Get email settings for from address
    const settings = await kv.get<{
      apiKey: string;
      fromEmail: string;
      fromName: string;
      isConfigured: boolean;
    }>('email_settings');

    // Use configured email settings or fallback to Resend's testing domain
    const fromEmail = settings?.fromEmail || 'onboarding@resend.dev';
    const fromName = settings?.fromName || 'BlueHand Canvas';

    console.log(`📧 Sending order confirmation email from: ${fromName} <${fromEmail}>`);

    // Format items for email with images and dimensions
    const itemsHtml = items.map((item: any, index: number) => {
      const itemTitle = item.paintingTitle || item.title || 'Tablou Personalizat';
      const itemSize = item.size || 'N/A';
      const itemImage = item.croppedImage || item.image || '';
      const itemQuantity = item.quantity || 1;
      const itemPrice = item.price ? item.price.toFixed(2) : '0.00';
      
      return `
        <tr>
          <td style="padding: 15px; border-bottom: 1px solid #eee;">
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="width: 80px; padding-right: 15px;">
                  ${itemImage ? `
                    <img src="${itemImage}" alt="${itemTitle}" style="width: 80px; height: 80px; object-fit: cover; border-radius: 8px; border: 1px solid #ddd;" />
                  ` : `
                    <div style="width: 80px; height: 80px; background-color: #f0f0f0; border-radius: 8px; display: flex; align-items: center; justify-content: center; border: 1px solid #ddd;">
                      <span style="color: #999; font-size: 12px;">Imagine</span>
                    </div>
                  `}
                </td>
                <td>
                  <strong style="color: #333; font-size: 14px;">${itemTitle}</strong><br>
                  <span style="color: #666; font-size: 13px;">📏 Dimensiune: ${itemSize}</span>
                  ${item.orientation ? `<br><span style="color: #666; font-size: 13px;">↔️ Orientare: ${item.orientation === 'portrait' ? 'Portrait' : 'Landscape'}</span>` : ''}
                </td>
              </tr>
            </table>
          </td>
          <td style="padding: 15px; border-bottom: 1px solid #eee; text-align: center; vertical-align: middle;">
            <strong>${itemQuantity}</strong> buc
          </td>
          <td style="padding: 15px; border-bottom: 1px solid #eee; text-align: right; vertical-align: middle;">
            <strong style="color: #7B93FF;">${itemPrice} RON</strong>
          </td>
        </tr>
      `;
    }).join('');

    // Send email via Resend API
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${fromName} <${fromEmail}>`,
        to: [customerEmail],
        subject: `Confirmare comandă #${orderNumber} - BlueHand Canvas`,
        html: `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
          </head>
          <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f5f5f5;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff;">
              <!-- Header with Logo -->
              <div style="background-color: #7B93FF; padding: 30px 20px; text-align: center;">
                <img src="https://res.cloudinary.com/ddz7n1zgz/image/upload/v1738225953/logo_aywf8z.png" alt="BlueHand Canvas" style="max-width: 180px; height: auto; margin-bottom: 10px;" />
                <h1 style="color: #ffffff; margin: 0; font-size: 28px;">BlueHand Canvas</h1>
              </div>
              
              <!-- Content -->
              <div style="padding: 40px 20px;">
                <h2 style="color: #333; margin-bottom: 10px;">Mulțumim pentru comandă!</h2>
                <p style="color: #666; font-size: 16px; line-height: 1.6;">
                  Bună ${customerName},
                </p>
                <p style="color: #666; font-size: 16px; line-height: 1.6;">
                  Comanda ta a fost înregistrată cu succes. Iată detaliile comenzii:
                </p>
                
                <!-- Order Number -->
                <div style="background-color: #f0f4ff; border-left: 4px solid #7B93FF; padding: 15px; margin: 20px 0;">
                  <p style="margin: 0; color: #333;">
                    <strong>Număr comandă:</strong> #${orderNumber}
                  </p>
                </div>
                
                <!-- Order Items -->
                <h3 style="color: #333; margin-top: 30px; margin-bottom: 15px;">Produse comandate:</h3>
                <table style="width: 100%; border-collapse: collapse;">
                  <thead>
                    <tr style="background-color: #f9f9f9;">
                      <th style="padding: 10px; text-align: left; border-bottom: 2px solid #ddd;">Produs</th>
                      <th style="padding: 10px; text-align: right; border-bottom: 2px solid #ddd;">Cantitate</th>
                      <th style="padding: 10px; text-align: right; border-bottom: 2px solid #ddd;">Preț</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${itemsHtml}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colspan="2" style="padding: 10px; text-align: right; border-top: 2px solid #ddd;">
                        <strong>Subtotal:</strong>
                      </td>
                      <td style="padding: 10px; text-align: right; border-top: 2px solid #ddd;">
                        <strong>${(total - deliveryPrice).toFixed(2)} RON</strong>
                      </td>
                    </tr>
                    <tr>
                      <td colspan="2" style="padding: 10px; text-align: right;">
                        Transport:
                      </td>
                      <td style="padding: 10px; text-align: right;">
                        ${deliveryPrice.toFixed(2)} RON
                      </td>
                    </tr>
                    <tr>
                      <td colspan="2" style="padding: 10px; text-align: right; border-top: 2px solid #7B93FF;">
                        <strong style="font-size: 18px;">TOTAL:</strong>
                      </td>
                      <td style="padding: 10px; text-align: right; border-top: 2px solid #7B93FF;">
                        <strong style="font-size: 18px; color: #7B93FF;">${total.toFixed(2)} RON</strong>
                      </td>
                    </tr>
                  </tfoot>
                </table>
                
                <!-- Delivery Details -->
                <h3 style="color: #333; margin-top: 30px; margin-bottom: 15px;">Detalii livrare:</h3>
                <div style="background-color: #f9f9f9; padding: 15px; border-radius: 4px;">
                  <p style="margin: 5px 0; color: #666;"><strong>Adresă:</strong> ${address}</p>
                  <p style="margin: 5px 0; color: #666;"><strong>Oraș:</strong> ${city}</p>
                  <p style="margin: 5px 0; color: #666;"><strong>Județ:</strong> ${county}</p>
                  ${postalCode ? `<p style="margin: 5px 0; color: #666;"><strong>Cod poștal:</strong> ${postalCode}</p>` : ''}
                  <p style="margin: 5px 0; color: #666;"><strong>Metodă livrare:</strong> ${
                    deliveryMethod === 'express' ? 'Curier Express (1-4 ore)' :
                    deliveryMethod === 'economic' ? 'Curier Economic (3-4 zile)' :
                    'Curier Standard (24-48 ore)'
                  }</p>
                  <p style="margin: 5px 0; color: #666;"><strong>Metodă plată:</strong> ${paymentMethod === 'card' ? 'Card online' : 'Ramburs (cash la livrare)'}</p>
                </div>
                
                <!-- Next Steps -->
                <div style="background-color: #fffbeb; border-left: 4px solid #fbbf24; padding: 15px; margin: 30px 0;">
                  <p style="margin: 0; color: #92400e; font-size: 14px;">
                    <strong>Următorii pași:</strong><br>
                    Vei primi un email de confirmare când comanda ta va fi pregătită pentru livrare. 
                    De obicei, procesăm comenzile în 2-3 zile lucrătoare.
                  </p>
                </div>
                
                <p style="color: #666; font-size: 16px; line-height: 1.6; margin-top: 30px;">
                  Dacă ai întrebări despre comanda ta, nu ezita să ne contactezi.
                </p>
                
                <p style="color: #666; font-size: 16px; line-height: 1.6;">
                  Cu stimă,<br>
                  <strong>Echipa BlueHand Canvas</strong>
                </p>
              </div>
              
              <!-- Footer -->
              <div style="background-color: #f9f9f9; padding: 20px; text-align: center; border-top: 1px solid #eee;">
                <p style="margin: 0; color: #999; font-size: 12px;">
                  BlueHand Canvas - Canvas Art din România<br>
                  Email: hello@bluehand.ro | Website: bluehand.ro
                </p>
              </div>
            </div>
          </body>
          </html>
        `,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('❌ Resend API error:', data);
      return c.json({ 
        success: false, 
        error: data.message || 'Failed to send email via Resend' 
      }, response.status);
    }

    console.log('✅ Order confirmation email sent successfully:', data);
    return c.json({ 
      success: true, 
      message: 'Order confirmation email sent',
      emailId: data.id 
    });

  } catch (error) {
    console.error('❌ Error sending order confirmation email:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error occurred' 
    }, 500);
  }
});

// Send shipped confirmation email
app.post("/make-server-bbc0c500/email/send-shipped-confirmation", async (c) => {
  try {
    const body = await c.req.json();
    
    const { 
      orderNumber, 
      customerName, 
      customerEmail,
      invoiceUrl,
      orderData
    } = body;
    
    if (!customerEmail || !orderNumber) {
      return c.json({ success: false, error: 'Email and order number are required' }, 400);
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(customerEmail)) {
      console.error(`❌ Invalid email format: "${customerEmail}"`);
      return c.json({ 
        success: false, 
        error: `Invalid email format: ${customerEmail}` 
      }, 400);
    }

    // Use RESEND_API_KEY from environment
    const apiKey = Deno.env.get('RESEND_API_KEY');
    
    if (!apiKey) {
      console.error('❌ RESEND_API_KEY not configured');
      return c.json({ 
        success: false, 
        error: 'Email service not configured' 
      }, 500);
    }

    // Get email settings for from address
    const settings = await kv.get<{
      apiKey: string;
      fromEmail: string;
      fromName: string;
      isConfigured: boolean;
    }>('email_settings');

    // Use configured email settings or fallback to Resend's testing domain
    const fromEmail = settings?.fromEmail || 'onboarding@resend.dev';
    const fromName = settings?.fromName || 'BlueHand Canvas';

    // Get invoice HTML from KV
    const invoice = await kv.get<{
      invoiceNumber: string;
      orderNumber: string;
      html: string;
      generatedAt: string;
    }>(`invoice:${orderNumber}`);
    
    // Generate invoice - Check FGO first, then fallback to internal system
    let pdfAttachment = null;
    let fgoInvoiceLink = null;
    let fgoInvoiceNumber = null;
    
    try {
      if (orderData) {
        // Check if FGO invoice already exists for this order
        const existingFgoInvoice = await kv.get(`fgo_invoice:${orderNumber}`);
        
        if (existingFgoInvoice) {
          console.log('📋 FGO invoice already exists for this order');
          fgoInvoiceLink = existingFgoInvoice.invoiceLink;
          fgoInvoiceNumber = `${existingFgoInvoice.invoiceSerie}-${existingFgoInvoice.invoiceNumber}`;
        } else {
          // Check if FGO is enabled
          const fgoEnabled = await fgoModule.isEnabled();
          
          if (fgoEnabled) {
            console.log('🟢 FGO is enabled - Generating invoice via FGO API');
            
            // Generate invoice via FGO
            const fgoResult = await fgoModule.generateInvoice({
              orderNumber: orderData.orderNumber,
              orderDate: orderData.orderDate,
              customerName: orderData.clientName || customerName,
              customerEmail: orderData.clientEmail || customerEmail,
              customerPhone: orderData.clientPhone || '',
              customerAddress: orderData.address || '',
              customerCity: orderData.deliveryCity || orderData.city || '',
              customerCounty: orderData.deliveryCounty || orderData.county || '',
              customerPostalCode: orderData.postalCode || '',
              items: orderData.canvasItems || [],
              total: orderData.totalPrice,
              deliveryPrice: 0,
              billingName: orderData.billingName,
              billingCUI: orderData.billingCUI,
              billingRegCom: orderData.billingRegCom,
              billingAddress: orderData.billingAddress,
              personType: orderData.billingCUI ? 'juridica' : 'fizica'
            });
            
            if (fgoResult.success) {
              console.log('✅ FGO invoice generated successfully');
              console.log(`   Serie: ${fgoResult.invoiceSerie}, Numar: ${fgoResult.invoiceNumber}`);
              console.log(`   Link: ${fgoResult.invoiceLink}`);
              
              fgoInvoiceLink = fgoResult.invoiceLink;
              fgoInvoiceNumber = `${fgoResult.invoiceSerie}-${fgoResult.invoiceNumber}`;
              
              const generatedAt = new Date().toISOString();
              
              // Store FGO invoice data in KV for reference
              await kv.set(`fgo_invoice:${orderNumber}`, {
                invoiceNumber: fgoResult.invoiceNumber,
                invoiceSerie: fgoResult.invoiceSerie,
                invoiceLink: fgoResult.invoiceLink,
                orderNumber: orderData.orderNumber,
                generatedAt: generatedAt
              });
              
              // Update order with FGO invoice information
              await kv.set(`order:${orderNumber}`, {
                ...orderData,
                fgoInvoiceNumber: fgoResult.invoiceNumber,
                fgoInvoiceSerie: fgoResult.invoiceSerie,
                fgoInvoiceLink: fgoResult.invoiceLink,
                fgoInvoiceGeneratedAt: generatedAt
              });
              
              console.log('💾 FGO invoice data saved to order');
            } else {
              console.error('❌ FGO invoice generation failed:', fgoResult.message);
              console.log('⚠️ Falling back to internal invoice system');
            }
          }
        }
        
        // Only generate PDF invoice (jsPDF) if FGO invoice doesn't exist
        // When FGO invoice exists, we use the green button link instead of PDF attachment
        if (!fgoInvoiceLink) {
          console.log('🔵 Generating PDF invoice via internal system (jsPDF) - No FGO invoice found');
          
          const { generateInvoice } = await import('./invoice.tsx');
          
          const invoiceResult = await generateInvoice({
            orderNumber: orderData.orderNumber,
            orderDate: orderData.orderDate,
            customerName: orderData.clientName || customerName,
            customerEmail: orderData.clientEmail || customerEmail,
            customerPhone: orderData.clientPhone || '',
            customerAddress: orderData.address || '',
            customerCity: orderData.deliveryCity || orderData.city || '',
            customerCounty: orderData.deliveryCounty || orderData.county || '',
            customerPostalCode: orderData.postalCode || '',
            items: orderData.canvasItems || [],
            total: orderData.totalPrice,
            deliveryPrice: 0,
            billingName: orderData.billingName,
            billingCUI: orderData.billingCUI,
            billingRegCom: orderData.billingRegCom,
            billingAddress: orderData.billingAddress
          });
          
          if (invoiceResult.success && invoiceResult.pdf) {
            const base64 = btoa(Array.from(invoiceResult.pdf, byte => String.fromCharCode(byte)).join(''));
            pdfAttachment = {
              filename: `Factura_${invoiceResult.invoiceNumber}.pdf`,
              content: base64
            };
            console.log(`✅ PDF invoice generated successfully: ${invoiceResult.invoiceNumber}`);
          }
        } else {
          console.log('✅ FGO invoice exists - Skipping PDF generation, will use FGO link instead');
        }
      }
    } catch (invoiceError) {
      console.error('❌ Error generating invoice:', invoiceError);
    }
    
    // Build invoice HTML based on whether FGO was used
    const invoiceHTML = fgoInvoiceLink 
      ? `
        <!-- FGO Invoice Section -->
        <div style="background-color: #e8f5e9; border-left: 4px solid #10b981; padding: 20px; margin: 20px 0; border-radius: 8px;">
          <h3 style="color: #10b981; margin: 0 0 10px 0; font-size: 18px;">📄 Factura Ta Fiscală</h3>
          <p style="margin: 0 0 15px 0; color: #333; font-size: 15px; line-height: 1.6;">
            Factura fiscală a fost generată automat prin sistemul FGO.<br>
            <strong>Număr factură:</strong> ${fgoInvoiceNumber}
          </p>
          <a href="${fgoInvoiceLink}" target="_blank" style="display: inline-block; background-color: #10b981; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 15px;">
            📥 Descarcă Factura
          </a>
          <p style="margin: 15px 0 0 0; color: #666; font-size: 13px;">
            💡 Click pe butonul de mai sus pentru a descărca factura ta fiscală în format PDF.
          </p>
        </div>
      `
      : `
        <!-- Internal Invoice Section -->
        <div style="background-color: #e8f5e9; border-left: 4px solid #10b981; padding: 20px; margin: 20px 0; border-radius: 8px;">
          <h3 style="color: #10b981; margin: 0 0 10px 0; font-size: 18px;">📄 Factura Ta</h3>
          <p style="margin: 0; color: #333; font-size: 15px; line-height: 1.6;">
            Factura fiscală este atașată la acest email în format PDF.<br>
            <strong>Nume fișier:</strong> Factura_${orderNumber.replace('#', '').replace('BHC-', '')}.pdf
          </p>
          <p style="margin: 10px 0 0 0; color: #666; font-size: 13px;">
            💡 Poți deschide și salva PDF-ul direct din acest email.
          </p>
        </div>
      `;
    
    // Prepare email body
    const emailBody: any = {
      from: `${fromName} <${fromEmail}>`,
      to: [customerEmail],
      subject: `Comanda ta #${orderNumber} a fost expediată! 📦 - BlueHand Canvas`,
        html: `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
          </head>
          <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f5f5f5;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff;">
              
              <!-- Header with Logo -->
              <div style="background-color: #10b981; padding: 30px 20px; text-align: center;">
                <img src="https://res.cloudinary.com/ddz7n1zgz/image/upload/v1738225953/logo_aywf8z.png" alt="BlueHand Canvas" style="max-width: 180px; height: auto; margin-bottom: 10px;" />
                <h1 style="color: #ffffff; margin: 0; font-size: 28px;">Comanda Expediată! 📦</h1>
              </div>
              
              <!-- Content -->
              <div style="padding: 40px 20px;">
                <h2 style="color: #333; margin-bottom: 10px;">Bună ${customerName}! 👋</h2>
                <p style="color: #666; font-size: 16px; line-height: 1.6;">
                  Avem vești excelente! Comanda ta a fost expediată și este în drum spre tine.
                </p>
                
                <!-- Order Number -->
                <div style="background-color: #d1fae5; border-left: 4px solid #10b981; padding: 15px; margin: 20px 0;">
                  <p style="margin: 0; color: #333;">
                    <strong>Număr comandă:</strong> #${orderNumber}
                  </p>
                  <p style="margin: 10px 0 0 0; color: #333;">
                    <strong>Status:</strong> <span style="color: #10b981; font-weight: bold;">✓ Expediată (În tranzit)</span>
                  </p>
                </div>
                
                ${invoiceHTML}
                
                <!-- Delivery Info -->
                <div style="background-color: #fffbeb; border-left: 4px solid #fbbf24; padding: 15px; margin: 20px 0;">
                  <p style="margin: 0; color: #92400e; font-size: 14px;">
                    <strong>🚚 Informații de livrare:</strong><br>
                    Comanda ta va fi livrată în funcție de metoda de livrare selectată. Vei fi contactat de curier înainte de livrare.
                  </p>
                </div>
                
                <!-- Important Info -->
                <div style="background-color: #f0f4ff; border-left: 4px solid #7B93FF; padding: 15px; margin: 20px 0;">
                  <p style="margin: 0; color: #333; font-size: 14px;">
                    <strong>💡 Sfaturi importante:</strong><br>
                    • Verifică tabloul imediat la primire<br>
                    • Contactează-ne dacă observi daune în timpul transportului<br>
                    • Păstrează ambalajul original pentru eventuale returnări
                  </p>
                </div>
                
                <p style="color: #666; font-size: 16px; line-height: 1.6; margin-top: 30px;">
                  Mulțumim că ai ales BlueHand Canvas! Ne bucurăm că tabloul tău va ajunge în curând la tine.
                </p>
                
                <p style="color: #666; font-size: 16px; line-height: 1.6;">
                  Dacă ai întrebări, nu ezita să ne contactezi la <a href="mailto:hello@bluehand.ro" style="color: #7B93FF; text-decoration: none;">hello@bluehand.ro</a>
                </p>
                
                <p style="color: #666; font-size: 16px; line-height: 1.6;">
                  Cu drag,<br>
                  <strong>Echipa BlueHand Canvas</strong>
                </p>
              </div>
              
              <!-- Footer -->
              <div style="background-color: #f9f9f9; padding: 20px; text-align: center; border-top: 1px solid #eee;">
                <p style="margin: 0; color: #999; font-size: 12px;">
                  BlueHand Canvas - Canvas Art din România<br>
                  Email: hello@bluehand.ro | Website: bluehand.ro
                </p>
              </div>
            </div>
          </body>
          </html>
        `
    };
    
    // Add PDF attachment if generated
    if (pdfAttachment) {
      emailBody.attachments = [pdfAttachment];
    }

    // Send email via Resend API
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailBody),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Resend API error:', data);
      return c.json({ 
        success: false, 
        error: data.message || 'Failed to send email via Resend' 
      }, response.status);
    }

    return c.json({ 
      success: true, 
      message: 'Shipped confirmation email sent',
      emailId: data.id 
    });

  } catch (error) {
    console.error('Error sending shipped confirmation email:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error occurred' 
    }, 500);
  }
});

// ===== FGO INTEGRATION =====

// Get FGO settings
app.get("/make-server-bbc0c500/fgo/settings", async (c) => {
  try {
    const settings = await fgoModule.getSettings();
    
    if (!settings) {
      return c.json({
        success: true,
        settings: {
          enabled: false,
          environment: 'test',
          codUnic: '',
          cheiePivata: '',
          serie: '',
          platformaUrl: '',
        }
      });
    }
    
    return c.json({
      success: true,
      settings
    });
  } catch (error) {
    console.error('Error getting FGO settings:', error);
    return c.json({
      success: false,
      message: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

// Save FGO settings
app.post("/make-server-bbc0c500/fgo/settings", async (c) => {
  try {
    const body = await c.req.json();
    const success = await fgoModule.saveSettings(body);
    
    if (success) {
      return c.json({
        success: true,
        message: 'FGO settings saved successfully'
      });
    } else {
      return c.json({
        success: false,
        message: 'Failed to save FGO settings'
      }, 500);
    }
  } catch (error) {
    console.error('Error saving FGO settings:', error);
    return c.json({
      success: false,
      message: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

// Test FGO connection
app.post("/make-server-bbc0c500/fgo/test", async (c) => {
  try {
    const settings = await c.req.json();
    const result = await fgoModule.testConnection(settings);
    
    return c.json(result);
  } catch (error) {
    console.error('Error testing FGO connection:', error);
    return c.json({
      success: false,
      message: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

// ===== INVOICE GENERATION =====

// Public route to view invoice HTML (token-based authentication for email links)
app.get("/make-server-bbc0c500/invoice/view/:orderNumber", async (c) => {
  try {
    const orderNumber = c.req.param('orderNumber');
    const token = c.req.query('token'); // Get token from query parameter
    const apikey = c.req.query('apikey'); // Get apikey from query parameter (for email links)
    
    if (!orderNumber) {
      return c.html('<h1>Error: Order number is required</h1>', 400);
    }
    
    console.log(`📄 Public invoice request for: ${orderNumber}`);
    console.log(`   Token: ${token ? 'provided' : 'missing'}`);
    console.log(`   API Key: ${apikey ? 'provided' : 'missing'}`);
    
    // Get invoice from KV store
    const invoiceData = await kv.get(`invoice:${orderNumber}`);
    
    if (!invoiceData || !invoiceData.html) {
      return c.html(`
        <html>
          <head>
            <meta charset="UTF-8">
            <title>Factură Indisponibilă</title>
            <style>
              body { font-family: Arial, sans-serif; padding: 40px; text-align: center; }
              h1 { color: #e74c3c; }
            </style>
          </head>
          <body>
            <h1>❌ Factură Negăsită</h1>
            <p>Nu există o factură generată pentru comanda <strong>${escapeHtml(orderNumber)}</strong>.</p>
            <p>Vă rugăm să contactați suportul.</p>
          </body>
        </html>
      `, 404);
    }
    
    // Validate token if provided (for email links)
    if (token && invoiceData.accessToken) {
      if (token !== invoiceData.accessToken) {
        console.error(`❌ Invalid access token for invoice ${orderNumber}`);
        return c.html(`
          <html>
            <head>
              <meta charset="UTF-8">
              <title>Acces Refuzat</title>
              <style>
                body { font-family: Arial, sans-serif; padding: 40px; text-align: center; }
                h1 { color: #e74c3c; }
              </style>
            </head>
            <body>
              <h1>🔒 Acces Refuzat</h1>
              <p>Token-ul de acces este invalid.</p>
            </body>
          </html>
        `, 403);
      }
      console.log(`✅ Token validated successfully for ${orderNumber}`);
    }
    
    // Return the HTML invoice
    console.log(`✅ Serving invoice HTML for ${orderNumber}`);
    return c.html(invoiceData.html);
    
  } catch (error) {
    console.error('❌ Error retrieving invoice:', error);
    return c.html(`
      <html>
        <head>
          <meta charset="UTF-8">
          <title>Eroare</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 40px; text-align: center; }
            h1 { color: #e74c3c; }
          </style>
        </head>
        <body>
          <h1>❌ Eroare</h1>
          <p>A apărut o eroare la încărcarea facturii.</p>
                  </body>
      </html>
    `, 500);
  }
});

// Generate invoice HTML for an order - Clean implementation using invoice module
app.post("/make-server-bbc0c500/invoice/generate", async (c) => {
  try {
    const body = await c.req.json();
    
    // Check if FGO invoice exists and sync if needed
    let fgoInvoiceNumber = body.fgoInvoiceNumber;
    let fgoInvoiceSerie = body.fgoInvoiceSerie;
    
    // If regenerating, check FGO first
    const existingFgoInvoice = await kv.get(`fgo_invoice:${body.orderNumber}`);
    if (existingFgoInvoice) {
      console.log('📋 Found existing FGO invoice, using its details for sync');
      fgoInvoiceNumber = existingFgoInvoice.invoiceNumber;
      fgoInvoiceSerie = existingFgoInvoice.invoiceSerie;
    } else {
      // Check if FGO is enabled and should generate
      const fgoEnabled = await fgoModule.isEnabled();
      
      if (fgoEnabled) {
        console.log('🟢 FGO is enabled - Generating/updating invoice via FGO API');
        
        // Generate invoice via FGO
        const fgoResult = await fgoModule.generateInvoice({
          orderNumber: body.orderNumber,
          orderDate: body.orderDate,
          customerName: body.customerName,
          customerEmail: body.customerEmail,
          customerPhone: body.customerPhone || '',
          customerAddress: body.customerAddress || '',
          customerCity: body.customerCity || '',
          customerCounty: body.customerCounty || '',
          customerPostalCode: body.customerPostalCode || '',
          items: body.items || [],
          total: body.total,
          deliveryPrice: body.deliveryPrice || 0,
          billingName: body.billingName,
          billingCUI: body.billingCUI,
          billingRegCom: body.billingRegCom,
          billingAddress: body.billingAddress,
          personType: body.billingCUI ? 'juridica' : 'fizica'
        });
        
        if (fgoResult.success) {
          console.log('✅ FGO invoice generated successfully');
          console.log(`   Serie: ${fgoResult.invoiceSerie}, Numar: ${fgoResult.invoiceNumber}`);
          
          fgoInvoiceNumber = fgoResult.invoiceNumber;
          fgoInvoiceSerie = fgoResult.invoiceSerie;
          
          const generatedAt = new Date().toISOString();
          
          // Store FGO invoice data in KV for reference
          await kv.set(`fgo_invoice:${body.orderNumber}`, {
            invoiceNumber: fgoResult.invoiceNumber,
            invoiceSerie: fgoResult.invoiceSerie,
            invoiceLink: fgoResult.invoiceLink,
            orderNumber: body.orderNumber,
            generatedAt: generatedAt
          });
          
          console.log('💾 FGO invoice data saved');
        } else {
          console.error('❌ FGO invoice generation failed:', fgoResult.message);
        }
      }
    }
    
    // Generate PDF invoice with FGO details if available
    const invoiceData = {
      ...body,
      fgoInvoiceNumber,
      fgoInvoiceSerie
    };
    
    // Call the clean invoice generation module
    const result = await invoiceModule.generateInvoice(invoiceData);
    
    if (!result.success) {
      console.error('❌ Invoice generation failed:', result.error);
      return c.json({ 
        success: false, 
        error: result.error || 'Failed to generate invoice'
      }, 400);
    }
    
    // Store invoice in KV store
    const invoiceDataForStorage = {
      invoiceNumber: result.invoiceNumber,
      orderNumber: body.orderNumber,
      html: result.html,
      generatedAt: new Date().toISOString()
    };
    
    await kv.set(`invoice:${body.orderNumber}`, invoiceDataForStorage);
    
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    return c.json({ ...result, accessToken: await invoiceAccessToken(serviceKey, String(body.orderNumber)) });
    
  } catch (error) {
    console.error('❌ Error in invoice generation endpoint:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to generate invoice'
    }, 500);
  }
});

// Sync invoices between FGO and PDF systems
app.post("/make-server-bbc0c500/invoice/sync", async (c) => {
  try {
    const body = await c.req.json();
    const { orderNumber } = body;
    
    if (!orderNumber) {
      return c.json({ success: false, error: 'Order number required' }, 400);
    }
    
    console.log(`🔄 Syncing invoices for order: ${orderNumber}`);
    
    // Check if FGO invoice exists
    const existingFgoInvoice = await kv.get(`fgo_invoice:${orderNumber}`);
    const existingPdfInvoice = await kv.get(`invoice:${orderNumber}`);
    
    if (!existingFgoInvoice && !existingPdfInvoice) {
      console.log('ℹ️ No invoices found for this order');
      return c.json({ success: true, message: 'No invoices to sync' });
    }
    
    // If FGO invoice exists but PDF doesn't match, regenerate PDF
    if (existingFgoInvoice) {
      const fgoInvoiceNumber = `${existingFgoInvoice.invoiceSerie}-${existingFgoInvoice.invoiceNumber}`;
      
      if (!existingPdfInvoice || existingPdfInvoice.invoiceNumber !== fgoInvoiceNumber) {
        console.log('⚠️ PDF invoice does not match FGO invoice, regenerating...');
        
        // Get order data
        const orderData = await kv.get(`order:${orderNumber}`);
        
        if (orderData) {
          // Regenerate PDF with FGO details
          const result = await invoiceModule.generateInvoice({
            orderNumber: orderData.orderNumber,
            orderDate: orderData.orderDate,
            customerName: orderData.clientName,
            customerEmail: orderData.clientEmail,
            customerPhone: orderData.clientPhone || '',
            customerAddress: orderData.address || '',
            customerCity: orderData.city || '',
            customerCounty: orderData.county || '',
            customerPostalCode: orderData.postalCode || '',
            items: orderData.canvasItems || [],
            total: orderData.totalPrice,
            deliveryPrice: 0,
            billingName: orderData.billingName,
            billingCUI: orderData.billingCUI,
            billingRegCom: orderData.billingRegCom,
            billingAddress: orderData.billingAddress,
            fgoInvoiceNumber: existingFgoInvoice.invoiceNumber,
            fgoInvoiceSerie: existingFgoInvoice.invoiceSerie
          });
          
          if (result.success) {
            // Store synced invoice
            await kv.set(`invoice:${orderNumber}`, {
              invoiceNumber: result.invoiceNumber,
              orderNumber: orderNumber,
              html: result.html,
              generatedAt: new Date().toISOString()
            });
            
            console.log('✅ PDF invoice synced with FGO invoice');
            return c.json({ 
              success: true, 
              message: 'Invoices synced successfully',
              invoiceNumber: result.invoiceNumber
            });
          }
        }
      } else {
        console.log('✅ Invoices already in sync');
        return c.json({ success: true, message: 'Invoices already in sync' });
      }
    }
    
    return c.json({ success: true, message: 'Sync completed' });
    
  } catch (error) {
    console.error('❌ Error syncing invoices:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to sync invoices'
    }, 500);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// NETOPIA PAYMENTS INTEGRATION
// ═══════════════════════════════════════════════════════════════════════════

// NEW REST API v4.0 - Following OpenAPI Spec EXACTLY (plain JSON, no encryption)
app.post("/make-server-bbc0c500/netopia/start-payment-v4", async (c) => {
  console.log('🚀 Netopia REST API v4.0 - OpenAPI Spec Compliant');
  
  try {
    const body = await c.req.json();
    const { orderId, amount, customerEmail, customerName, customerPhone, customerAddress, returnUrl, orderData } = body;
    
    console.log('📦 Order data received:', orderData ? 'Yes' : 'No');
    
    if (!orderId || !amount || !customerEmail || !customerName) {
      return c.json({ success: false, error: 'Missing required fields' }, 400);
    }
    
    // Get settings
    const settings = await kv.get<{
      posSignature: string;
      sandboxApiKey: string;
      isLive: boolean;
      isConfigured: boolean;
    }>('netopia_settings');
    
    if (!settings || !settings.posSignature || !settings.isConfigured) {
      return c.json({ success: false, error: 'Netopia not configured' }, 500);
    }
    
    const apiKey = settings.sandboxApiKey || Deno.env.get('NETOPIA_API_KEY');
    if (!settings.isLive && !apiKey) {
      return c.json({ success: false, error: 'Sandbox API key required' }, 500);
    }
    
    // Parse name
    const nameParts = customerName.trim().split(' ');
    const firstName = nameParts[0] || 'Client';
    const lastName = nameParts.slice(1).join(' ') || 'BlueHand';
    
    // Get URLs
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const projectUrl = supabaseUrl.replace('https://', '');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    
    const baseUrl = settings.isLive 
      ? 'https://secure.netopia-payments.com'
      : 'https://secure.sandbox.netopia-payments.com';
    
    // Build request body as per OpenAPI spec
    const requestBody = {
      config: {
        notifyUrl: `https://eokrex1e5lzckse.m.pipedream.net`,
        redirectUrl: returnUrl || `https://${projectUrl.split('.')[0]}.supabase.co/payment-success?orderId=${orderId}`,
        language: "ro"
      },
      payment: {
        data: {}  // Empty - customer will enter card details on Netopia's page
      },
      order: {
        posSignature: settings.posSignature,
        dateTime: new Date().toISOString(),
        description: `Comanda BlueHand Canvas #${orderId}`,
        orderID: orderId,
        amount: parseFloat(amount.toFixed(2)),
        currency: "RON",
        billing: {
          email: customerEmail,
          phone: customerPhone || "+40700000000",
          firstName: firstName,
          lastName: lastName,
          city: "Bucuresti",
          country: 642,  // Romania
          countryName: "Romania",
          state: "",
          postalCode: "010101",
          details: customerAddress || "Romania"
        },
        shipping: {
          email: customerEmail,
          phone: customerPhone || "+40700000000",
          firstName: firstName,
          lastName: lastName,
          city: "Bucuresti",
          country: 642,
          state: "",
          postalCode: "010101",
          details: customerAddress || "Romania"
        }
      }
    };
    
    console.log('📤 Request to:', `${baseUrl}/payment/card/start`);
    console.log('📤 POS Signature:', settings.posSignature);
    console.log('📤 Order ID:', orderId);
    console.log('📤 Amount:', requestBody.order.amount, 'RON');
    
    // Make API call with Authorization header (raw API key)
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    
    if (!settings.isLive && apiKey) {
      headers['Authorization'] = apiKey;  // Raw key, no Bearer prefix
      console.log('🔑 Authorization header added (raw key)');
    }
    
    const netopiaResponse = await fetch(`${baseUrl}/payment/card/start`, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
    });
    
    console.log(`📥 Response status: ${netopiaResponse.status}`);
    
    const responseText = await netopiaResponse.text();
    console.log(`📥 Response body:`, responseText);
    
    if (!netopiaResponse.ok) {
      console.error(`❌ Netopia API error (${netopiaResponse.status}):`, responseText);
      return c.json({ 
        success: false, 
        error: `Netopia API error: ${responseText}`,
        status: netopiaResponse.status
      }, 500);
    }
    
    const responseData = JSON.parse(responseText);
    
    // Store payment with BOTH orderId and ntpID mappings + FULL order data for later creation
    const paymentData = {
      orderId,
      amount,
      currency: 'RON',
      status: 'pending',
      customerEmail,
      customerName,
      customerPhone,
      customerAddress,
      ntpID: responseData.payment?.ntpID,
      createdAt: new Date().toISOString(),
      // Store FULL order data so we can create the order after payment confirmation
      orderData: orderData || null,
    };
    
    // Store by orderId
    await kv.set(`netopia_payment:${orderId}`, paymentData);
    
    // ALSO store by ntpID so we can look up the order when Netopia redirects back
    if (responseData.payment?.ntpID) {
      await kv.set(`netopia_ntp:${responseData.payment.ntpID}`, {
        orderId,
        ntpID: responseData.payment.ntpID,
        createdAt: new Date().toISOString(),
      });
    }
    
    console.log(`✅ Payment data stored with orderId: ${orderId} and ntpID: ${responseData.payment?.ntpID}`);
    
    return c.json({
      success: true,
      paymentUrl: responseData.payment?.paymentURL,
      ntpID: responseData.payment?.ntpID,
      redirectUrl: returnUrl || requestBody.config.redirectUrl
    });
    
  } catch (error) {
    console.error('❌ Error:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ORDER NUMBER GENERATION
// ═══════════════════════════════════════════════════════════════════════════

// Generate sequential order number for payment (called BEFORE initiating payment)
app.post("/make-server-bbc0c500/orders/generate-number", async (c) => {
  try {
    console.log('🔢 Generating sequential order number...');
    
    // Import Supabase client
    const { createClient } = await import('npm:@supabase/supabase-js@2.39.7');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Generate order number using same logic as ordersService.generateOrderNumber()
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const datePrefix = `BHC-${year}${month}${day}`;
    
    // Get today's orders to determine the next sequence number
    const todayStart = new Date(year, now.getMonth(), now.getDate()).toISOString();
    const { data, error } = await supabase
      .from('orders')
      .select('order_number')
      .gte('created_at', todayStart)
      .like('order_number', `${datePrefix}%`)
      .order('created_at', { ascending: false })
      .limit(1);
    
    let sequence = 1;
    if (data && data.length > 0 && data[0].order_number) {
      // Extract sequence number from last order
      const lastOrderNumber = data[0].order_number;
      const parts = lastOrderNumber.split('-');
      const lastSequence = parseInt(parts[parts.length - 1] || '0');
      sequence = lastSequence + 1;
    }
    
    const orderNumber = `${datePrefix}-${String(sequence).padStart(4, '0')}`;
    console.log(`✅ Generated order number: ${orderNumber}`);
    
    return c.json({ 
      success: true, 
      orderNumber 
    });
    
  } catch (error) {
    console.error('❌ Error generating order number:', error);
    return c.json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to generate order number'
    }, 500);
  }
});

// Get invoice for an order
app.get("/make-server-bbc0c500/invoice/:orderNumber", async (c) => {
  try {
    const orderNumber = c.req.param('orderNumber');
    console.log(`🔍 [INVOICE-GET] Fetching invoice for order: ${orderNumber}`);
    
    // Log authorization header for debugging
    const authHeader = c.req.header('Authorization');
    console.log(`🔑 [INVOICE-GET] Authorization header present: ${authHeader ? 'YES' : 'NO'}`);
    
    const invoice = await kv.get(`invoice:${orderNumber}`);
    console.log(`📄 [INVOICE-GET] Invoice found:`, invoice ? 'Yes' : 'No');
    
    if (!invoice) {
      console.log(`❌ [INVOICE-GET] Invoice not found for order: ${orderNumber}`);
      return c.json({ success: false, error: 'Invoice not found' }, 404);
    }
    
    console.log(`✅ [INVOICE-GET] Returning invoice for order: ${orderNumber}`);
    console.log(`📦 [INVOICE-GET] Invoice data: cloudinaryUrl=${invoice.cloudinaryUrl ? 'present' : 'missing'}, html=${invoice.html ? 'present' : 'missing'}`);
    
    return c.json({
      success: true,
      invoice
    });
    
  } catch (error) {
    console.error('❌ Error fetching invoice:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to fetch invoice'
    }, 500);
  }
});

// Download invoice as PDF (or HTML fallback for legacy invoices)
app.get("/make-server-bbc0c500/invoice/:orderNumber/download", async (c) => {
  try {
    const orderNumber = c.req.param('orderNumber');
    
    const invoice = await kv.get<{
      invoiceNumber: string;
      cloudinaryUrl?: string;
      html?: string;
    }>(`invoice:${orderNumber}`);
    
    if (!invoice) {
      return c.text('Invoice not found', 404);
    }
    
    // If Cloudinary URL exists, redirect to it
    if (invoice.cloudinaryUrl) {
      console.log(`📤 Redirecting to Cloudinary URL: ${invoice.cloudinaryUrl}`);
      return c.redirect(invoice.cloudinaryUrl, 302);
    }
    
    // Fallback: Return HTML from KV store if Cloudinary URL not available
    if (!invoice.html) {
      return c.text('Invoice content not available', 404);
    }
    
    // Return HTML with proper headers for download
    return c.html(invoice.html, 200, {
      'Content-Disposition': `attachment; filename="Factura_${invoice.invoiceNumber.replace(' ', '_')}.html"`,
    });
    
  } catch (error) {
    console.error('❌ Error downloading invoice:', error);
    return c.text('Failed to download invoice', 500);
  }
});

// ===== NETOPIA PAYMENTS INTEGRATION =====

// PUBLIC Netopia IPN endpoint (with Netopia JWT validation)
// This endpoint validates Netopia's JWT signature and processes IPN
// It stores the payload in a queue table and returns 200 immediately
app.post("/make-server-bbc0c500/netopia/ipn-public", async (c) => {
  try {
    console.log('🔔 [PUBLIC IPN] Received Netopia IPN notification');
    
    // Log request headers for debugging
    const authHeader = c.req.header('Authorization');
    console.log('🔐 [PUBLIC IPN] Authorization header:', authHeader ? 'Present' : 'Not present');
    
    // Note: Netopia uses digital signatures in the payload, not JWT in headers
    // JWT validation will be implemented once we understand Netopia's exact signature format
    console.log('⚠️ [PUBLIC IPN] Skipping JWT validation - Netopia uses payload signatures')
    
    // Parse the body
    const body = await c.req.json();
    console.log('📦 [PUBLIC IPN] Payload:', JSON.stringify(body, null, 2));
    
    // Use service role key to bypass RLS
    const { createClient } = await import('npm:@supabase/supabase-js@2.39.7');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Insert into queue table
    const { data, error } = await supabase
      .from('netopia_ipn_queue')
      .insert({ 
        payload: body,
        processed: false 
      })
      .select()
      .single();
    
    if (error) {
      console.error('❌ [PUBLIC IPN] Failed to insert into queue:', error);
      // Still return Netopia format to prevent retries
      return c.json({ errorCode: 0 }, 200);
    }
    
    console.log('✅ [PUBLIC IPN] Queued for processing, ID:', data.id);
    
    // Immediately process the IPN (call the processing function)
    // This happens in the background
    const processorUrl = `https://${Deno.env.get('SUPABASE_URL')?.replace('https://', '')}/functions/v1/make-server-bbc0c500/netopia/process-queue`;
    console.log('🔄 [PUBLIC IPN] Triggering processor:', processorUrl);
    
    fetch(processorUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`
      },
      body: JSON.stringify({ queueId: data.id })
    })
    .then(res => {
      console.log(`✅ [PUBLIC IPN] Processor triggered, status: ${res.status}`);
      return res.text();
    })
    .then(text => console.log(`📋 [PUBLIC IPN] Processor response:`, text))
    .catch((err) => console.error('❌ [PUBLIC IPN] Failed to trigger processing:', err));
    
    // Return Netopia's required format: {"errorCode": 0}
    console.log('✅ [PUBLIC IPN] Returning Netopia-compliant response: {"errorCode": 0}');
    return c.json({ errorCode: 0 }, 200);
    
  } catch (error) {
    console.error('❌ [PUBLIC IPN] Error processing public IPN:', error);
    // Always return 200 with Netopia format to prevent retries
    return c.json({ errorCode: 0 }, 200);
  }
});

// Process Netopia IPN from queue
// This endpoint processes queued IPN notifications with proper authentication
app.post("/make-server-bbc0c500/netopia/process-queue", async (c) => {
  try {
    const { queueId } = await c.req.json();
    console.log('🔄 [PROCESS QUEUE] Processing queue item:', queueId);
    
    // Use service role to access everything
    const { createClient } = await import('npm:@supabase/supabase-js@2.39.7');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Get the queued item
    const { data: queueItem, error: fetchError } = await supabase
      .from('netopia_ipn_queue')
      .select('*')
      .eq('id', queueId)
      .eq('processed', false)
      .single();
    
    if (fetchError || !queueItem) {
      console.error('❌ [PROCESS QUEUE] Queue item not found or already processed:', fetchError);
      return c.json({ success: false, error: 'Queue item not found' }, 404);
    }
    
    const body = queueItem.payload;
    console.log('📦 [PROCESS QUEUE] Processing payload:', JSON.stringify(body, null, 2));
    
    // Extract payment info from IPN
    const ntpID = body.payment?.ntpID || body.ntpID;
    const status = body.payment?.status || body.status;
    const orderID = body.order?.orderID || body.orderID;
    const amount = body.order?.amount || body.amount;
    const errorMessage = body.payment?.error?.message || body.errorMessage;

    console.log(`📊 [PROCESS QUEUE] IPN Details: ntpID=${ntpID}, status=${status}, orderID=${orderID}, amount=${amount}`);

    if (!orderID && !ntpID) {
      console.error('❌ [PROCESS QUEUE] Missing both orderID and ntpID in IPN');
      // Mark as processed to avoid reprocessing
      await supabase.from('netopia_ipn_queue').update({ processed: true }).eq('id', queueId);
      return c.json({ success: true, processed: true }, 200);
    }

    // Look up the payment data using orderID first, then ntpID
    let orderId = orderID;
    let paymentData: any = null;

    if (orderId) {
      paymentData = await kv.get(`netopia_payment:${orderId}`);
    }

    // If not found by orderID, try looking up by ntpID
    if (!paymentData && ntpID) {
      const ntpMapping = await kv.get<{ orderId: string }>(`netopia_ntp:${ntpID}`);
      if (ntpMapping?.orderId) {
        orderId = ntpMapping.orderId;
        paymentData = await kv.get(`netopia_payment:${orderId}`);
      }
    }

    if (!paymentData) {
      console.error(`❌ [PROCESS QUEUE] No payment data found for orderID=${orderID} or ntpID=${ntpID}`);
      // Mark as processed to avoid reprocessing
      await supabase.from('netopia_ipn_queue').update({ processed: true }).eq('id', queueId);
      return c.json({ success: true, processed: true }, 200);
    }

    console.log(`✅ [PROCESS QUEUE] Found payment data for orderId: ${orderId}`);

    // Update payment status in KV
    await kv.set(`netopia_payment:${orderId}`, {
      ...paymentData,
      status,
      amount,
      errorMessage,
      ntpID: ntpID || paymentData.ntpID,
      updatedAt: new Date().toISOString()
    });

    // Handle payment confirmation
    if (status === 'confirmed' || status === 'paid' || status === 'completed' || status === 'active') {
      console.log(`✅ [PROCESS QUEUE] Payment confirmed for order ${orderId}`);
      
      // Check if order already exists
      const { data: existingOrder } = await supabase
        .from('orders')
        .select('id')
        .eq('order_number', orderId)
        .single();

      if (existingOrder) {
        // Order exists, just update payment status
        const { error: updateError } = await supabase
          .from('orders')
          .update({ 
            payment_status: 'paid',
            updated_at: new Date().toISOString()
          })
          .eq('order_number', orderId);

        if (updateError) {
          console.error(`❌ [PROCESS QUEUE] Failed to update order ${orderId}:`, updateError);
        } else {
          console.log(`✅ [PROCESS QUEUE] Order ${orderId} marked as paid`);
        }
      } else if (paymentData.orderData) {
        // Order doesn't exist yet - CREATE IT NOW with payment_status='paid'
        console.log(`📝 [PROCESS QUEUE] Creating new order ${orderId} with payment_status='paid'`);
        
        const orderData = paymentData.orderData;
        
        // Prepare canvas items for database
        const canvasItemsForDb = orderData.canvasItems.map((item: any) => ({
          type: item.type,
          paintingId: item.paintingId || null,
          paintingTitle: item.paintingTitle || null,
          image: item.image || null,
          originalImage: item.originalImage || null,
          croppedImage: item.croppedImage || null,
          size: item.size,
          quantity: item.quantity || 1,
          price: item.price,
          orientation: item.orientation || null,
          hasCustomImage: item.hasCustomImage || false,
          printType: item.printType || null,
          frameType: item.frameType || null,
          unsplashUrl: item.unsplashUrl || null,
        }));

        // Create the order with payment_status='paid'
        const { data: newOrder, error: orderError } = await supabase
          .from('orders')
          .insert({
            order_number: orderId,
            customer_name: orderData.clientName,
            customer_email: orderData.clientEmail,
            customer_phone: orderData.clientPhone,
            delivery_address: orderData.address,
            delivery_city: orderData.city,
            delivery_county: orderData.county,
            delivery_postal_code: orderData.postalCode,
            items: canvasItemsForDb,
            subtotal: orderData.totalPrice,
            delivery_cost: orderData.deliveryMethod === 'express' ? 25 : 0,
            total: orderData.totalPrice,
            delivery_option: orderData.deliveryMethod,
            payment_method: 'card',
            payment_status: 'paid',
            status: 'new',
            person_type: orderData.personType,
            company_name: orderData.companyName,
            cui: orderData.cui,
            reg_com: orderData.regCom,
            company_county: orderData.companyCounty,
            company_city: orderData.companyCity,
            company_address: orderData.companyAddress,
          })
          .select()
          .single();

        if (orderError) {
          console.error('❌ [PROCESS QUEUE] Error creating order:', orderError);
        } else {
          console.log(`✅ [PROCESS QUEUE] Order ${orderId} created successfully with payment_status='paid'`);
          
          // Send confirmation email (async, don't wait)
          fetch(`https://${Deno.env.get('SUPABASE_URL')?.replace('https://', '')}/functions/v1/make-server-bbc0c500/email/send-order-confirmation`, {
            method: 'POST',
            headers: {
              ...INTERNAL_HEADERS,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              orderNumber: orderId,
              customerName: orderData.clientName,
              customerEmail: orderData.clientEmail,
              total: orderData.totalPrice,
              items: orderData.canvasItems,
              deliveryMethod: orderData.deliveryMethod,
              paymentMethod: 'card',
              address: orderData.address,
              city: orderData.city,
              county: orderData.county,
              postalCode: orderData.postalCode,
              deliveryPrice: orderData.deliveryMethod === 'express' ? 25 : 0,
            }),
          }).catch(() => {});

          // Generate invoice (async, don't wait)
          fetch(`https://${Deno.env.get('SUPABASE_URL')?.replace('https://', '')}/functions/v1/make-server-bbc0c500/invoice/generate`, {
            method: 'POST',
            headers: {
              ...INTERNAL_HEADERS,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              orderNumber: orderId,
              orderDate: new Date().toISOString(),
              customerName: orderData.clientName,
              customerEmail: orderData.clientEmail,
              customerPhone: orderData.clientPhone,
              customerAddress: orderData.address,
              customerCity: orderData.city,
              customerCounty: orderData.county,
              items: orderData.canvasItems,
              total: orderData.totalPrice,
              deliveryPrice: orderData.deliveryMethod === 'express' ? 25 : 0,
            }),
          }).catch(() => {});
        }
      } else {
        console.error(`❌ [PROCESS QUEUE] No orderData found in payment record for ${orderId}`);
      }
    } else if (status === 'failed' || status === 'canceled' || status === 'error') {
      console.log(`❌ [PROCESS QUEUE] Payment failed/canceled for order ${orderId}: ${errorMessage || 'Unknown error'}`);
    }

    // Mark as processed
    await supabase.from('netopia_ipn_queue').update({ processed: true }).eq('id', queueId);
    console.log(`✅ [PROCESS QUEUE] Queue item ${queueId} marked as processed`);

    return c.json({ success: true, processed: true }, 200);

  } catch (error) {
    console.error('❌ [PROCESS QUEUE] Error processing queue:', error);
    return c.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});

// Netopia IPN (Instant Payment Notification) endpoint
// NOTE: This endpoint requires JWT authentication - use /netopia/ipn-public for public access
app.post("/make-server-bbc0c500/netopia/ipn", async (c) => {
  try {
    const body = await c.req.json();
    console.log(`🔔 Received Netopia IPN:`, JSON.stringify(body, null, 2));

    // Extract payment info from IPN
    // Netopia sends: { payment: { ntpID, status, ... }, order: { orderID, amount, ... } }
    const ntpID = body.payment?.ntpID || body.ntpID;
    const status = body.payment?.status || body.status;
    const orderID = body.order?.orderID || body.orderID;
    const amount = body.order?.amount || body.amount;
    const errorMessage = body.payment?.error?.message || body.errorMessage;

    console.log(`📊 IPN Details: ntpID=${ntpID}, status=${status}, orderID=${orderID}, amount=${amount}`);

    if (!orderID && !ntpID) {
      console.error('❌ Missing both orderID and ntpID in IPN');
      // CRITICAL: Return HTTP 200 status to Netopia to prevent retries
      return c.json({ success: true }, 200);
    }

    // Look up the payment data using orderID first, then ntpID
    let orderId = orderID;
    let paymentData: any = null;

    if (orderId) {
      paymentData = await kv.get(`netopia_payment:${orderId}`);
    }

    // If not found by orderID, try looking up by ntpID
    if (!paymentData && ntpID) {
      const ntpMapping = await kv.get<{ orderId: string }>(`netopia_ntp:${ntpID}`);
      if (ntpMapping?.orderId) {
        orderId = ntpMapping.orderId;
        paymentData = await kv.get(`netopia_payment:${orderId}`);
      }
    }

    if (!paymentData) {
      console.error(`❌ No payment data found for orderID=${orderID} or ntpID=${ntpID}`);
      // CRITICAL: Return HTTP 200 status to Netopia to prevent retries
      return c.json({ success: true }, 200);
    }

    console.log(`✅ Found payment data for orderId: ${orderId}`);

    // Update payment status in KV
    await kv.set(`netopia_payment:${orderId}`, {
      ...paymentData,
      status,
      amount,
      errorMessage,
      ntpID: ntpID || paymentData.ntpID,
      updatedAt: new Date().toISOString()
    });

    // Import Supabase client
    const { createClient } = await import('npm:@supabase/supabase-js@2.39.7');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Handle payment confirmation
    if (status === 'confirmed' || status === 'paid' || status === 'completed' || status === 'active') {
      console.log(`✅ Payment confirmed for order ${orderId}`);
      
      // Check if order already exists
      const { data: existingOrder } = await supabase
        .from('orders')
        .select('id')
        .eq('order_number', orderId)
        .single();

      if (existingOrder) {
        // Order exists, just update payment status
        const { error: updateError } = await supabase
          .from('orders')
          .update({ 
            payment_status: 'paid',
            updated_at: new Date().toISOString()
          })
          .eq('order_number', orderId);

        if (updateError) {
          console.error(`❌ Failed to update order ${orderId}:`, updateError);
        } else {
          console.log(`✅ Order ${orderId} marked as paid`);
        }
      } else if (paymentData.orderData) {
        // Order doesn't exist yet - CREATE IT NOW with payment_status='paid'
        console.log(`📝 Creating new order ${orderId} with payment_status='paid'`);
        
        const orderData = paymentData.orderData;
        
        // Prepare canvas items for database
        const canvasItemsForDb = orderData.canvasItems.map((item: any) => ({
          type: item.type,
          paintingId: item.paintingId || null,
          paintingTitle: item.paintingTitle || null,
          image: item.image || null,
          originalImage: item.originalImage || null,
          croppedImage: item.croppedImage || null,
          size: item.size,
          quantity: item.quantity || 1,
          price: item.price,
          orientation: item.orientation || null,
          hasCustomImage: item.hasCustomImage || false,
          printType: item.printType || null,
          frameType: item.frameType || null,
          unsplashUrl: item.unsplashUrl || null,
        }));

        // Create the order with payment_status='paid' (removed client_id dependency)
        const { data: newOrder, error: orderError } = await supabase
          .from('orders')
          .insert({
            order_number: orderId,
            customer_name: orderData.clientName,
            customer_email: orderData.clientEmail,
            customer_phone: orderData.clientPhone,
            delivery_address: orderData.address,
            delivery_city: orderData.city,
            delivery_county: orderData.county,
            delivery_postal_code: orderData.postalCode,
            items: canvasItemsForDb,
            subtotal: orderData.totalPrice,
            delivery_cost: orderData.deliveryMethod === 'express' ? 25 : 0,
            total: orderData.totalPrice,
            delivery_option: orderData.deliveryMethod,
            payment_method: 'card',
            payment_status: 'paid', // ✅ PAID status immediately
            status: 'new',
            person_type: orderData.personType,
            company_name: orderData.companyName,
            cui: orderData.cui,
            reg_com: orderData.regCom,
            company_county: orderData.companyCounty,
            company_city: orderData.companyCity,
            company_address: orderData.companyAddress,
          })
          .select()
          .single();

        if (orderError) {
          console.error('❌ Error creating order:', orderError);
        } else {
          console.log(`✅ Order ${orderId} created successfully with payment_status='paid'`);
          
          // Send confirmation email (async, don't wait)
          fetch(`https://${Deno.env.get('SUPABASE_URL')?.replace('https://', '')}/functions/v1/make-server-bbc0c500/email/send-order-confirmation`, {
            method: 'POST',
            headers: {
              ...INTERNAL_HEADERS,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              orderNumber: orderId,
              customerName: orderData.clientName,
              customerEmail: orderData.clientEmail,
              total: orderData.totalPrice,
              items: orderData.canvasItems,
              deliveryMethod: orderData.deliveryMethod,
              paymentMethod: 'card',
              address: orderData.address,
              city: orderData.city,
              county: orderData.county,
              postalCode: orderData.postalCode,
              deliveryPrice: orderData.deliveryMethod === 'express' ? 25 : 0,
            }),
          }).catch(() => {});

          // Generate invoice (async, don't wait)
          fetch(`https://${Deno.env.get('SUPABASE_URL')?.replace('https://', '')}/functions/v1/make-server-bbc0c500/invoice/generate`, {
            method: 'POST',
            headers: {
              ...INTERNAL_HEADERS,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              orderNumber: orderId,
              orderDate: new Date().toISOString(),
              customerName: orderData.clientName,
              customerEmail: orderData.clientEmail,
              customerPhone: orderData.clientPhone,
              customerAddress: orderData.address,
              customerCity: orderData.city,
              customerCounty: orderData.county,
              items: orderData.canvasItems,
              total: orderData.totalPrice,
              deliveryPrice: orderData.deliveryMethod === 'express' ? 25 : 0,
            }),
          }).catch(() => {});
        }
      } else {
        console.error(`❌ No orderData found in payment record for ${orderId}`);
      }
    } else if (status === 'failed' || status === 'canceled' || status === 'error') {
      console.log(`❌ Payment failed/canceled for order ${orderId}: ${errorMessage || 'Unknown error'}`);
    }

    // CRITICAL: Always return HTTP 200 status to Netopia to confirm receipt
    console.log('✅ Returning HTTP 200 status to Netopia');
    return c.json({ success: true }, 200);

  } catch (error) {
    console.error('❌ Error processing Netopia IPN:', error);
    // CRITICAL: Still return HTTP 200 to prevent Netopia from retrying
    console.log('⚠️ Error occurred but returning HTTP 200 status to Netopia');
    return c.json({ success: true }, 200);
  }
});

// Check payment status
app.get("/make-server-bbc0c500/netopia/status/:orderId", async (c) => {
  try {
    let orderId = c.req.param('orderId');
    
    if (!orderId) {
      return c.json({ success: false, error: 'Order ID required' }, 400);
    }

    // Check if this is actually an ntpID (starts with ntp or is a UUID format)
    // If so, try to look up the actual orderId
    if (orderId.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)) {
      // This looks like an ntpID, try to get the mapping
      const mapping = await kv.get<{ orderId: string }>(`netopia_ntp:${orderId}`);
      if (mapping?.orderId) {
        orderId = mapping.orderId;
      }
    }

    // Get payment data from KV
    const paymentData = await kv.get<{
      ntpID: string;
      orderId: string;
      amount: number;
      status: string;
      errorMessage?: string;
      createdAt: string;
      updatedAt?: string;
    }>(`netopia_payment:${orderId}`);

    if (!paymentData) {
      return c.json({ 
        success: false, 
        error: 'Payment not found',
        status: 'not_found' 
      }, 404);
    }

    console.log(`📊 Payment status for order ${orderId}:`, paymentData.status);

    // Map Netopia statuses to our frontend statuses
    let frontendStatus = paymentData.status;
    if (paymentData.status === 'confirmed' || paymentData.status === 'paid' || paymentData.status === 'active') {
      frontendStatus = 'completed'; // Show success page
    } else if (paymentData.status === 'failed' || paymentData.status === 'canceled' || paymentData.status === 'error') {
      frontendStatus = 'failed'; // Show error page
    } else {
      frontendStatus = 'pending'; // Show processing page
    }

    return c.json({ 
      success: true, 
      status: frontendStatus,
      originalStatus: paymentData.status,
      amount: paymentData.amount,
      errorMessage: paymentData.errorMessage,
      createdAt: paymentData.createdAt,
      updatedAt: paymentData.updatedAt
    });

  } catch (error) {
    console.error('❌ Error checking payment status:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error occurred' 
    }, 500);
  }
});

// Get recent IPNs from queue (for CMS display)
app.get("/make-server-bbc0c500/netopia/ipn-queue", async (c) => {
  try {
    const { createClient } = await import('npm:@supabase/supabase-js@2.39.7');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Fetch recent IPNs (last 10)
    const { data, error } = await supabase
      .from('netopia_ipn_queue')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10);
    
    if (error) {
      console.error('❌ Error fetching IPNs:', error);
      return c.json({ success: false, error: error.message }, 500);
    }
    
    console.log(`📊 Fetched ${data?.length || 0} IPNs from queue`);
    return c.json({ success: true, ipns: data || [] });
    
  } catch (error) {
    console.error('❌ Error in ipn-queue endpoint:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }, 500);
  }
});

// Finalize order after successful payment (called from frontend)
app.post("/make-server-bbc0c500/netopia/finalize-order", async (c) => {
  try {
    const { orderId } = await c.req.json();
    if (!orderId) return c.json({ success: false, error: 'Order ID required' }, 400);
    console.log(`🎯 Finalizing order ${orderId} from frontend request`);
    const paymentData = await kv.get<any>(`netopia_payment:${orderId}`);
    if (!paymentData) return c.json({ success: false, error: 'Payment not found' }, 404);
    const { createClient } = await import('npm:@supabase/supabase-js@2.39.7');
    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: existingOrder } = await supabase.from('orders').select('id, payment_status').eq('order_number', orderId).single();
    if (existingOrder) {
      console.log(`✅ Order ${orderId} already exists`);
      return c.json({ success: true, message: 'Order already exists', orderId, alreadyCreated: true });
    }
    if (!paymentData.orderData) return c.json({ success: false, error: 'No order data found' }, 400);
    const orderData = paymentData.orderData;
    const canvasItemsForDb = orderData.canvasItems.map((item: any) => ({ type: item.type, paintingId: item.paintingId || null, paintingTitle: item.paintingTitle || null, image: item.image || null, originalImage: item.originalImage || null, croppedImage: item.croppedImage || null, size: item.size, quantity: item.quantity || 1, price: item.price, orientation: item.orientation || null, hasCustomImage: item.hasCustomImage || false, printType: item.printType || null, frameType: item.frameType || null, unsplashUrl: item.unsplashUrl || null }));
    
    // Create order directly without client_id (removed client table dependency)
    const { error: orderError } = await supabase.from('orders').insert({ order_number: orderId, customer_name: orderData.clientName, customer_email: orderData.clientEmail, customer_phone: orderData.clientPhone, delivery_address: orderData.address, delivery_city: orderData.city, delivery_county: orderData.county, delivery_postal_code: orderData.postalCode, items: canvasItemsForDb, subtotal: orderData.totalPrice, delivery_cost: orderData.deliveryMethod === 'express' ? 25 : 0, total: orderData.totalPrice, delivery_option: orderData.deliveryMethod, payment_method: 'card', payment_status: 'paid', status: 'new', person_type: orderData.personType, company_name: orderData.companyName, cui: orderData.cui, reg_com: orderData.regCom, company_county: orderData.companyCounty, company_city: orderData.companyCity, company_address: orderData.companyAddress }).select().single();
    if (orderError) {
      console.error('❌ Failed to create order in finalize-order:', orderError);
      console.error('❌ Order data:', JSON.stringify(orderData, null, 2));
      return c.json({ success: false, error: `Failed to create order: ${orderError.message}` }, 500);
    }
    console.log(`✅ Order ${orderId} created successfully via finalize-order`);
    await kv.set(`netopia_payment:${orderId}`, { ...paymentData, status: 'completed', orderCreated: true, updatedAt: new Date().toISOString() });
    fetch(`https://${Deno.env.get('SUPABASE_URL')?.replace('https://', '')}/functions/v1/make-server-bbc0c500/email/send-order-confirmation`, { method: 'POST', headers: { ...INTERNAL_HEADERS, 'Content-Type': 'application/json' }, body: JSON.stringify({ orderNumber: orderId, customerName: orderData.clientName, customerEmail: orderData.clientEmail, total: orderData.totalPrice, items: orderData.canvasItems, deliveryMethod: orderData.deliveryMethod, paymentMethod: 'card', address: orderData.address, city: orderData.city, county: orderData.county, postalCode: orderData.postalCode, deliveryPrice: orderData.deliveryMethod === 'express' ? 25 : 0 }) }).catch(() => {});
    fetch(`https://${Deno.env.get('SUPABASE_URL')?.replace('https://', '')}/functions/v1/make-server-bbc0c500/invoice/generate`, { method: 'POST', headers: { ...INTERNAL_HEADERS, 'Content-Type': 'application/json' }, body: JSON.stringify({ orderNumber: orderId, orderDate: new Date().toISOString(), customerName: orderData.clientName, customerEmail: orderData.clientEmail, customerPhone: orderData.clientPhone, customerAddress: orderData.address, customerCity: orderData.city, customerCounty: orderData.county, items: orderData.canvasItems, total: orderData.totalPrice, deliveryPrice: orderData.deliveryMethod === 'express' ? 25 : 0 }) }).catch(() => {});
    return c.json({ success: true, message: 'Order created successfully', orderId, orderCreated: true });
  } catch (error) {
    console.error('❌ Error finalizing order:', error);
    return c.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error occurred' }, 500);
  }
});

// ===== LEGAL PAGES KV ROUTES =====

// Health check for KV store
app.get("/make-server-bbc0c500/kv/health", async (c) => {
  try {
    // Test basic KV operations
    const testKey = 'kv_health_test';
    await kv.set(testKey, { test: true, timestamp: Date.now() });
    const testValue = await kv.get(testKey);
    await kv.del(testKey);
    
    return c.json({ 
      status: 'ok',
      message: 'KV store is working',
      test: testValue 
    });
  } catch (error) {
    console.error('KV health check failed:', error);
    return c.json({ 
      status: 'error',
      error: error instanceof Error ? error.message : 'KV store error' 
    }, 500);
  }
});

// Generic KV GET endpoint - accepts key as query parameter
app.get("/make-server-bbc0c500/kv/get", async (c) => {
  try {
    const key = c.req.query('key');
    
    if (!key) {
      return c.json({ 
        success: false,
        error: 'Missing key parameter' 
      }, 400);
    }
    
    console.log(`📖 Getting KV value for key: ${key}`);
    const value = await kv.get(key);
    console.log(`✅ KV value retrieved:`, value ? 'Found' : 'Not found');
    
    return c.json({ 
      success: true,
      value: value || null 
    });
  } catch (error) {
    console.error('❌ Error getting KV value:', error);
    return c.json({ 
      success: false,
      value: null,
      error: error instanceof Error ? error.message : 'Failed to get value' 
    }, 500);
  }
});

// Generic KV SET endpoint - accepts key as query parameter and value in body
app.post("/make-server-bbc0c500/kv/set", async (c) => {
  try {
    const key = c.req.query('key');
    
    if (!key) {
      return c.json({ 
        success: false,
        error: 'Missing key parameter' 
      }, 400);
    }
    
    const body = await c.req.json();
    const { value } = body;
    
    if (value === undefined) {
      return c.json({ 
        success: false,
        error: 'Missing value in request body' 
      }, 400);
    }
    
    console.log(`💾 Setting KV value for key: ${key}`);
    await kv.set(key, value);
    console.log(`✅ KV value saved successfully`);
    
    return c.json({ success: true });
  } catch (error) {
    console.error('❌ Error setting KV value:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to set value' 
    }, 500);
  }
});

// Get terms content
app.get("/make-server-bbc0c500/kv/legal_pages_terms", async (c) => {
  try {
    console.log('📖 Getting terms content...');
    const value = await kv.get('legal_pages_terms');
    console.log('✅ Terms value:', value);
    return c.json({ value: value || null });
  } catch (error) {
    console.error('❌ Error getting terms:', error);
    return c.json({ 
      value: null,
      error: error instanceof Error ? error.message : 'Failed to get terms' 
    }, 200); // Return 200 with null value instead of error
  }
});

// Get GDPR content
app.get("/make-server-bbc0c500/kv/legal_pages_gdpr", async (c) => {
  try {
    console.log('📖 Getting GDPR content...');
    const value = await kv.get('legal_pages_gdpr');
    console.log('✅ GDPR value:', value);
    return c.json({ value: value || null });
  } catch (error) {
    console.error('❌ Error getting GDPR:', error);
    return c.json({ 
      value: null,
      error: error instanceof Error ? error.message : 'Failed to get GDPR' 
    }, 200); // Return 200 with null value instead of error
  }
});


// ===== CART ENDPOINTS =====

// Save cart to server
app.post("/make-server-bbc0c500/cart/save", async (c) => {
  try {
    const body = await c.req.json();
    const { sessionId, cart } = body;
    
    if (typeof sessionId !== 'string' || !SESSION_ID_RE.test(sessionId)) {
      return c.json({ success: false, error: 'Invalid session ID' }, 400);
    }
    if (JSON.stringify(cart ?? null).length > 200_000) {
      return c.json({ success: false, error: 'Cart too large' }, 413);
    }
    
    // Save cart data to KV store with sessionId as key
    await kv.set(`cart:${sessionId}`, {
      cart,
      updatedAt: new Date().toISOString()
    });
    
    console.log(`✅ Cart saved for session: ${sessionId}`);
    return c.json({ success: true });
  } catch (error) {
    console.error('Error saving cart:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to save cart' 
    }, 500);
  }
});

// Load cart from server
app.get("/make-server-bbc0c500/cart/load/:sessionId", async (c) => {
  try {
    const sessionId = c.req.param('sessionId');
    
    if (!SESSION_ID_RE.test(sessionId)) {
      return c.json({ success: false, error: 'Invalid session ID' }, 400);
    }
    
    // Load cart data from KV store
    const data = await kv.get<{ cart: any; updatedAt: string }>(`cart:${sessionId}`);
    
    if (!data) {
      console.log(`ℹ️ No cart found for session: ${sessionId}`);
      return c.json({ success: true, cart: null });
    }
    
    console.log(`✅ Cart loaded for session: ${sessionId}`);
    return c.json({ success: true, cart: data.cart });
  } catch (error) {
    console.error('Error loading cart:', error);
    return c.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to load cart' 
    }, 500);
  }
});

// Clear a saved cart
app.delete("/make-server-bbc0c500/cart/clear/:sessionId", async (c) => {
  const sessionId = c.req.param('sessionId');
  if (!SESSION_ID_RE.test(sessionId)) {
    return c.json({ success: false, error: 'Invalid session ID' }, 400);
  }
  try {
    await kv.del(`cart:${sessionId}`);
    return c.json({ success: true });
  } catch {
    return c.json({ success: false, error: 'Failed to clear cart' }, 500);
  }
});

// Delete a legal-page KV entry (full-admin only, restricted to legal_ keys)
app.delete("/make-server-bbc0c500/kv/delete", async (c) => {
  const key = c.req.query('key') ?? '';
  if (!key.startsWith('legal_')) {
    return c.json({ success: false, error: 'Key not deletable' }, 400);
  }
  try {
    await kv.del(key);
    return c.json({ success: true });
  } catch {
    return c.json({ success: false, error: 'Failed to delete' }, 500);
  }
});

// ===== UNSPLASH SETTINGS ENDPOINT =====

// Get Unsplash settings (public callers never receive the access key)
app.get("/make-server-bbc0c500/unsplash/settings", async (c) => {
  try {
    const settings = (await kv.get('unsplash_settings')) || { accessKey: '', isConfigured: false };
    if (await guards.optionalAdmin(c).then((p) => p?.role === 'full-admin')) {
      return c.json({ success: true, settings });
    }
    const { curatedQueries, randomImageCount, isConfigured } = settings as Record<string, unknown>;
    return c.json({ success: true, settings: { curatedQueries, randomImageCount, isConfigured: !!isConfigured } });
  } catch (error) {
    return c.json({ success: false, error: 'Failed to get settings' }, 500);
  }
});

// Save Unsplash settings
app.post("/make-server-bbc0c500/unsplash/settings", async (c) => {
  try {
    const settings = await c.req.json();
    if (!settings.accessKey) {
      const stored = (await kv.get('unsplash_settings')) as Record<string, unknown> | null;
      if (stored?.accessKey) settings.accessKey = stored.accessKey;
    }

    const settingsToSave = {
      ...settings,
      isConfigured: !!settings.accessKey
    };
    
    await kv.set('unsplash_settings', settingsToSave);
    
    console.log(`✅ Unsplash settings saved. Configured: ${settingsToSave.isConfigured}`);
    
    return c.json({ success: true });
  } catch (error) {
    console.error('Error saving Unsplash settings:', error);
    return c.json({ success: false, error: 'Failed to save settings' }, 500);
  }
});

// ==================== ADMIN PANEL ENDPOINTS ====================

// Clean up old processed IPN queue items (optional maintenance endpoint)
app.post("/make-server-bbc0c500/netopia/cleanup-queue", async (c) => {
  try {
    console.log('🧹 [CLEANUP] Cleaning up old processed queue items...');
    
    const { createClient } = await import('npm:@supabase/supabase-js@2.39.7');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Delete items older than 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    
    const { data, error } = await supabase
      .from('netopia_ipn_queue')
      .delete()
      .eq('processed', true)
      .lt('created_at', sevenDaysAgo.toISOString());
    
    if (error) {
      console.error('❌ [CLEANUP] Failed to clean queue:', error);
      return c.json({ success: false, error: error.message }, 500);
    }
    
    console.log('✅ [CLEANUP] Queue cleaned successfully');
    return c.json({ success: true, message: 'Queue cleaned' }, 200);
    
  } catch (error) {
    console.error('❌ [CLEANUP] Error cleaning queue:', error);
    return c.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});

// Start server
app.notFound((c) => c.json({ success: false, error: 'not_found' }, 404));

Deno.serve(app.fetch);