package com.preetprajapati.attendwise;

import com.android.billingclient.api.*;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name="PlaySubscriptions")
public class PlaySubscriptions extends Plugin implements PurchasesUpdatedListener {
    private static final String SKU = "attendwise_pro";
    private BillingClient billing;
    private boolean connecting;

    @Override public void load() {
        billing = BillingClient.newBuilder(getContext()).setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection().build();
    }
    private boolean ok(BillingResult result) {
        return result.getResponseCode()==BillingClient.BillingResponseCode.OK;
    }
    private void ready(PluginCall call, Runnable run) {
        getActivity().runOnUiThread(() -> {
            if(billing.isReady()) { run.run(); return; }
            if(connecting) { call.reject("Google Play is connecting. Retry in a moment."); return; }
            connecting = true;
            billing.startConnection(new BillingClientStateListener() {
                public void onBillingSetupFinished(BillingResult result) {
                    connecting = false;
                    if(ok(result)) run.run(); else call.reject("Google Play unavailable.");
                }
                public void onBillingServiceDisconnected() { connecting = false; }
            });
        });
    }

    @PluginMethod public void restore(PluginCall call) {
        ready(call, () -> billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.SUBS).build(), (result,list) -> {
                if(!ok(result)) { call.reject("Could not restore Play purchases."); return; }
                JSObject response = new JSObject();
                for(Purchase p:list) if(p.getProducts().contains(SKU)) {
                    if(p.getPurchaseState()==Purchase.PurchaseState.PURCHASED) {
                        response.put("token",p.getPurchaseToken());
                        break;
                    }
                    if(p.getPurchaseState()==Purchase.PurchaseState.PENDING) response.put("pending",true);
                }
                call.resolve(response);
            }));
    }

    @PluginMethod public void offer(PluginCall call) {
        String plan = call.getString("plan","annual");
        if(!"monthly".equals(plan) && !"annual".equals(plan)) {
            call.reject("Unknown plan."); return;
        }
        String period = "monthly".equals(plan) ? "P1M" : "P1Y";
        QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(SKU).setProductType(BillingClient.ProductType.SUBS).build();
        ready(call, () -> billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder()
            .setProductList(Collections.singletonList(product)).build(), (result,details) -> {
                if(!ok(result) || details.getProductDetailsList().isEmpty()) {
                    call.reject("Subscription unavailable on this Play account."); return;
                }
                ProductDetails item = details.getProductDetailsList().get(0);
                List<ProductDetails.SubscriptionOfferDetails> offers = item.getSubscriptionOfferDetails();
                if(offers!=null) for(ProductDetails.SubscriptionOfferDetails offer:offers) {
                    if(!plan.equals(offer.getBasePlanId()) || offer.getOfferId()!=null) continue;
                    List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
                    if(phases.size()!=1 || !period.equals(phases.get(0).getBillingPeriod()) ||
                        phases.get(0).getRecurrenceMode()!=ProductDetails.RecurrenceMode.INFINITE_RECURRING) continue;
                    String price = phases.get(0).getFormattedPrice();
                    JSObject out = new JSObject();
                    out.put("price",price);
                    if(!call.getBoolean("buy",false)) { call.resolve(out); return; }
                    if(!price.equals(call.getString("price"))) { call.reject("Price changed. Refresh before purchasing."); return; }
                    BillingFlowParams.ProductDetailsParams entry = BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(item).setOfferToken(offer.getOfferToken()).build();
                    BillingFlowParams flow = BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(Collections.singletonList(entry)).build();
                    getActivity().runOnUiThread(() -> {
                        if(ok(billing.launchBillingFlow(getActivity(),flow))) call.resolve(out);
                        else call.reject("Could not open Google Play.");
                    });
                    return;
                }
                call.reject("No eligible plan.");
            }));
    }
    @Override public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        JSObject status = new JSObject();
        status.put("code",result.getResponseCode());
        notifyListeners("changed",status,true);
    }
    @Override protected void handleOnDestroy() {
        if(billing!=null) billing.endConnection();
    }
}
