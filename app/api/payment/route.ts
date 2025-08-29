import { NextResponse } from 'next/server';

/**
 * PayPal Capture API (Next.js App Router)
 *
 * This endpoint securely captures a PayPal order after user approval on the client.
 * The browser sends only non-sensitive data (e.g., orderID); this route exchanges the
 * server-side secret for an access token and calls PayPal's capture API.
 *
 * Environment variables
 * - NEXT_PUBLIC_PAYPAL_CLIENT_ID: Public client ID used by the browser SDK (not secret)
 * - PAYPAL_CLIENT_SECRET: Server-only secret to obtain access tokens (keep private)
 * - PAYPAL_API_URL: Optional. Defaults to sandbox https://api-m.sandbox.paypal.com
 *
 * Security
 * - Do NOT place secrets in client code; this route runs on Node.js runtime.
 * - Consider adding your own auth/rate limiting/CSRF controls as needed for production.
 *
 * @module api/payment
 */

// Ensure this route runs on the Node.js runtime (not Edge),
// because we rely on Buffer and server-to-server fetches.
/** Ensure this route runs on the Node.js runtime (not Edge). */
export const runtime = 'nodejs';

/**
 * Payload from the client after PayPal approval.
 * Note: amount is informational; capture is based on the PayPal order itself.
 */
interface PaymentData {
  /** Payer name (optional convenience copied from PayPal order) */
  name: string;
  /** Payer email (optional convenience copied from PayPal order) */
  email: string;
  /** Total amount as a string with 2 decimals (e.g., "29.99") */
  amount: string;
  /** PayPal order ID returned from actions.order.create */
  orderID: string;
}

const PAYPAL_API_URL = process.env.PAYPAL_API_URL || 'https://api-m.sandbox.paypal.com';

/**
 * Request a PayPal OAuth2 access token using client credentials.
 *
 * @returns {Promise<string>} Bearer access token
 * @throws If credentials are missing or PayPal responds with an error
 */
async function getPayPalAccessToken(): Promise<string> {
  try {
    const clientId = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID;
    const clientSecret = process.env.PAYPAL_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error('Missing PayPal credentials. Ensure NEXT_PUBLIC_PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET are set.');
    }

    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

    const response = await fetch(`${PAYPAL_API_URL}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    const data = await response.json();
    if (!response.ok) {
      console.error('PayPal token error:', data);
      throw new Error(`Failed to get PayPal token (${response.status}): ${data.error_description || data.message || 'Unknown error'}`);
    }
    return data.access_token as string;
  } catch (error) {
    console.error('Error getting PayPal access token:', error);
    throw error;
  }
}

/**
 * Capture a PayPal order by ID.
 *
 * @param {string} orderID - The PayPal order ID to capture
 * @param {string} accessToken - Bearer token from getPayPalAccessToken
 * @returns {Promise<any>} Raw PayPal capture response
 * @throws If PayPal returns a non-2xx response
 */
async function capturePayPalOrder(orderID: string, accessToken: string): Promise<any> {
  try {
    console.log(`Capturing order ${orderID}...`);
    const response = await fetch(`${PAYPAL_API_URL}/v2/checkout/orders/${orderID}/capture`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    const data = await response.json();
    if (!response.ok) {
      console.error('PayPal capture error:', data);
      throw new Error(`Capture failed (${response.status}): ${data.debug_id || data.message || 'Unknown error'}`);
    }
    console.log('Capture response:', data);
    return data;
  } catch (error) {
    console.error('Error capturing PayPal order:', error);
    throw error;
  }
}

/**
 * POST /api/payment
 *
 * Receives { name, email, amount, orderID } from the client and performs a server-side
 * PayPal capture. Returns a normalized success shape including capture ID and status.
 *
 * @param {Request} request - Next.js Request with JSON body
 * @returns {Promise<NextResponse>} JSON response with success or error
 */
export async function POST(request: Request) {
  try {
    const data: PaymentData = await request.json();
    console.log('Received payment data:', data);

    // Validate the payment data
    if (!data.name || !data.email || !data.amount || !data.orderID) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    // Get PayPal access token
    const accessToken = await getPayPalAccessToken();
    console.log('Got PayPal access token');

    // Capture the payment
    const captureData = await capturePayPalOrder(data.orderID, accessToken);
    console.log('PayPal capture response:', captureData);

    // Check if capture was successful (either order status COMPLETED or first capture COMPLETED)
    const topLevelStatus = captureData?.status;
    const firstCaptureStatus = captureData?.purchase_units?.[0]?.payments?.captures?.[0]?.status;
    const captureId = captureData?.purchase_units?.[0]?.payments?.captures?.[0]?.id || captureData?.id;

    if (topLevelStatus !== 'COMPLETED' && firstCaptureStatus !== 'COMPLETED') {
      console.log(`Invalid capture status: top=${topLevelStatus}, capture=${firstCaptureStatus}`);
      return NextResponse.json(
        { error: `Payment capture failed with status: ${topLevelStatus || firstCaptureStatus || 'UNKNOWN'}`, raw: captureData },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { 
        success: true,
        message: 'Payment captured successfully',
        data: {
          name: data.name,
          email: data.email,
          amount: data.amount,
          orderID: data.orderID,
          captureID: captureId,
          captureStatus: firstCaptureStatus || topLevelStatus
        }
      },
      { status: 200 }
    );

  } catch (error) {
    console.error('Payment processing error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/** Simple health-check for this endpoint. */
export async function GET() {
  return NextResponse.json(
    { message: 'Payment API endpoint' },
    { status: 200 }
  );
}
