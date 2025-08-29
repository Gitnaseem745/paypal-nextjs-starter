# PayPal + Next.js (Plug-and-Play Starter)

Minimal, copy/paste-friendly PayPal Checkout integration for Next.js (App Router, TypeScript).
This folder contains only the pieces you need:

- `components/PayPalPayment.tsx` — reusable client component
- `app/api/payment/route.ts` — secure server capture endpoint

## 1) Install dependencies

```bash
npm i @paypal/react-paypal-js react react-dom
```

(If you already have React/Next.js, just add `@paypal/react-paypal-js`.)

## 2) Add env vars (.env.local)

```
NEXT_PUBLIC_PAYPAL_CLIENT_ID=your_sandbox_client_id
PAYPAL_CLIENT_SECRET=your_sandbox_secret
# Optional (defaults to sandbox)
PAYPAL_API_URL=https://api-m.sandbox.paypal.com
```

For Live later:
- Use `https://api-m.paypal.com`
- Switch to your Live client/secret

## 3) Copy files into your Next.js app

- Copy `components/PayPalPayment.tsx` into your app's `components/`
- Copy `app/api/payment/route.ts` into your app (same path)

## 4) Use the component

```tsx
import PayPalPayment from "@/components/PayPalPayment";

export default function Checkout() {
  const total = 29.99;
  return (
    <PayPalPayment
      amount={total}
      currency="USD"
      description="Starter Plan"
      onSuccess={(r) => console.log("Captured:", r)}
      onError={(e) => console.error(e)}
    />
  );
}
```

If you already mount a global PayPalScriptProvider, add `includeScriptProvider={false}`.

## 5) API contract

POST `/api/payment`

Request
```
{ "name": string, "email": string, "amount": string, "orderID": string }
```

Success
```
{ "success": true, "data": { "captureID": string, "captureStatus": "COMPLETED", ... } }
```

## 6) Notes
- No secrets on client. Capture is server-side.
- Amount must be > 0; the button disables otherwise.
- For authorize-then-capture later: set `intent="authorize"` and implement Authorizations API on server.
