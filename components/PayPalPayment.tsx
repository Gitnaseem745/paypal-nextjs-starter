"use client";

import React, { useMemo, useState } from "react";
import {
    PayPalScriptProvider,
    PayPalButtons,
    type PayPalButtonsComponentProps,
} from "@paypal/react-paypal-js";

/** Supported transaction intents. */
type Intent = "capture" | "authorize";

/**
 * Props for PayPalPayment — a plug-and-play PayPal Checkout button for SaaS apps.
 */
export interface PayPalPaymentProps {
    /**
     * Required amount to charge. Will be normalized to a 2-decimal string.
     * Examples: 10, 10.5, "10.50"
     */
    amount: number | string;
    /** ISO currency code (default: "USD"). */
    currency?: string;
    /** Optional purchase description to show in PayPal and your receipts. */
    description?: string;
    /**
     * Optional: override the client ID; if omitted, uses NEXT_PUBLIC_PAYPAL_CLIENT_ID from env.
     * Useful for multi-tenant/white-label setups.
     */
    clientId?: string;
    /** Transaction intent (default: "capture"). */
    intent?: Intent;
    /**
     * Server endpoint that performs the PayPal capture securely. Default: "/api/payment".
     * You can customize both the URL and the payload via `buildCapturePayload`.
     */
    captureEndpoint?: string;
    /**
     * Customize the JSON payload posted to your capture endpoint.
     * Add any metadata your backend needs (tenantId, planId, etc.).
     */
    buildCapturePayload?: (ctx: {
        /** PayPal order ID */
        orderID: string;
        /** 2-decimal string amount */
        amount: string;
        /** Currency code */
        currency: string;
        /** Optional description */
        description?: string;
        /** Raw PayPal order details from actions.order.get() */
        order: any;
    }) => Record<string, unknown>;
    /** Callback when capture succeeds; receives your server response JSON. */
    onSuccess?: (result: any) => void;
    /** Callback for any PayPal or network error. */
    onError?: (error: unknown) => void;
    /** Callback when the user cancels the PayPal flow. */
    onCancel?: () => void;
    /** Disable the PayPal button. */
    disabled?: boolean;
    /** Pass-through for PayPal smart button style. */
    style?: PayPalButtonsComponentProps["style"];
    /**
     * If your app already renders a global PayPalScriptProvider, set this false
     * to avoid loading the SDK twice.
     */
    includeScriptProvider?: boolean;
}

function toAmountString(v: number | string): string {
    const n = typeof v === "string" ? Number(v) : v;
    if (!isFinite(n)) return "0.00";
    return Math.max(0, n).toFixed(2);
}

/**
 * PayPalPayment component
 *
 * Reusable, secure PayPal Checkout wrapper designed for copy/paste across SaaS apps:
 * - Client creates the order through PayPal Smart Buttons (no secrets in the browser)
 * - Server captures the order using your secret on the capture endpoint
 * - Props let you adapt metadata, endpoints, and styles without changing internals
 */
export default function PayPalPayment({
    amount,
    currency = "USD",
    description,
    clientId,
    intent = "capture",
    captureEndpoint = "/api/payment",
    buildCapturePayload,
    onSuccess,
    onError,
    onCancel,
    disabled,
    style,
    includeScriptProvider = true,
}: PayPalPaymentProps) {
    const [isProcessing, setIsProcessing] = useState(false);

    const resolvedClientId = clientId || process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID || "";
    const amountStr = useMemo(() => toAmountString(amount), [amount]);
    const intentUpper = (intent === "authorize" ? "AUTHORIZE" : "CAPTURE") as "CAPTURE" | "AUTHORIZE";
    const intentLower = intent === "authorize" ? "authorize" : "capture"; // For SDK URL

    const defaultBuildPayload = (ctx: {
        orderID: string;
        amount: string;
        currency: string;
        description?: string;
        order: any;
    }) => {
        const payerName = ctx.order?.payer?.name?.given_name || ctx.order?.payer?.name?.full_name || "";
        const payerEmail = ctx.order?.payer?.email_address || "";
        return {
            name: payerName,
            email: payerEmail,
            amount: ctx.amount,
            orderID: ctx.orderID,
            // You can append any metadata fields here in your server route safely.
            // metadata: { currency: ctx.currency, description: ctx.description }
        } as Record<string, unknown>;
    };

    const Button = (
        <PayPalButtons
            style={style}
            disabled={disabled || isProcessing || Number(amountStr) <= 0}
            fundingSource={undefined}
            createOrder={(data, actions) => {
                if (Number(amountStr) <= 0) {
                    const err = new Error("Amount must be greater than zero");
                    onError?.(err);
                    return Promise.reject(err);
                }
                return actions.order.create({
                    intent: intentUpper,
                    purchase_units: [
                        {
                            amount: {
                                value: amountStr,
                                currency_code: currency,
                            },
                            description,
                        },
                    ],
                });
            }}
            onApprove={async (data, actions) => {
                setIsProcessing(true);
                try {
                    // Get order details from PayPal (client-side, no secrets)
                    const order = await actions.order?.get?.();
                    const payloadBuilder = buildCapturePayload || defaultBuildPayload;
                    const payload = payloadBuilder({
                        orderID: data.orderID!,
                        amount: amountStr,
                        currency,
                        description,
                        order,
                    });

                    // Call your server to securely capture the payment
                    const res = await fetch(captureEndpoint, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload),
                    });

                    if (!res.ok) {
                        const text = await res.text();
                        let msg = `Payment capture failed (${res.status})`;
                        try {
                            const j = JSON.parse(text);
                            if (j?.error) msg = `${msg}: ${j.error}`;
                        } catch { }
                        throw new Error(msg);
                    }

                    const result = await res.json();
                    onSuccess?.(result);
                } catch (e) {
                    onError?.(e);
                } finally {
                    setIsProcessing(false);
                }
            }}
            onCancel={() => {
                onCancel?.();
            }}
            onError={(err) => {
                onError?.(err);
            }}
        />
    );

    if (!includeScriptProvider) return Button;

    return (
        <PayPalScriptProvider
            options={{
                clientId: resolvedClientId,
                currency,
                intent: intentLower,
                components: "buttons",
            }}
        >
            {Button}
        </PayPalScriptProvider>
    );
}
