package expo.modules.daywritewidgets

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.*
import expo.modules.kotlin.Promise
import org.json.JSONArray
import org.json.JSONObject

/** Direct Google Play connection. Only the authenticated server grants access. */
class PlayBilling {
  private val main = Handler(Looper.getMainLooper())
  private var client: BillingClient? = null
  private var pending: Promise? = null
  private var expectedProduct: String? = null
  private var expectedAccount: String? = null
  private val timeout = Runnable { finishError("The store did not finish. Use Restore purchases to recover any completed purchase.") }
  private fun finishError(message: String) { val p=pending; pending=null; expectedProduct=null; expectedAccount=null;main.removeCallbacks(timeout);p?.reject("PLAY_BILLING",message,null) }
  private fun connection(context: Context, promise: Promise, action: (BillingClient)->Unit) {
    main.post {
      var waiting=true
      val deadline=Runnable {if(waiting){waiting=false;promise.reject("PLAY_TIMEOUT","Google Play connection timed out. Please retry.",null)}}
      main.postDelayed(deadline,30000)
      fun connected(billing:BillingClient){if(waiting){waiting=false;main.removeCallbacks(deadline);action(billing)}}
      var current=client
      if(current==null){
        current=BillingClient.newBuilder(context.applicationContext)
          .setListener { result,purchases ->
            val product=expectedProduct
            val account=expectedAccount
            val approved=if(product==null||account==null) null else purchases?.firstOrNull { it.products.contains(product) && it.accountIdentifiers?.obfuscatedAccountId==account }
            if(result.responseCode!=BillingClient.BillingResponseCode.OK)finishError(if(result.responseCode==BillingClient.BillingResponseCode.USER_CANCELED) "Purchase cancelled. Nothing was unlocked." else "Google Play could not finish this purchase (${result.responseCode}). Try restore before purchasing again.")
            else if(approved!=null){val callback=pending;pending=null;expectedProduct=null;expectedAccount=null;main.removeCallbacks(timeout);callback?.resolve(purchaseJson(approved).toString())}
          }
          .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
          .enableAutoServiceReconnection().build()
        client=current
      }
      val ready=current
      if(ready.isReady) connected(ready)
      else ready.startConnection(object:BillingClientStateListener {
        override fun onBillingSetupFinished(result:BillingResult){main.post {if(result.responseCode==BillingClient.BillingResponseCode.OK)connected(ready) else if(waiting){waiting=false;main.removeCallbacks(deadline);promise.reject("PLAY_UNAVAILABLE","Google Play Billing is unavailable (${result.responseCode}). Check Play Store, the app package and tester account.",null)}}}
        override fun onBillingServiceDisconnected() {}
      })
    }
  }
  private fun details(billing:BillingClient,products:List<String>,promise:Promise,action:(List<ProductDetails>)->Unit){
    var waiting=true
    val deadline=Runnable {if(waiting){waiting=false;promise.reject("PLAY_TIMEOUT","Google Play product lookup timed out. Refresh offers.",null)}}
    main.postDelayed(deadline,30000)
    val params=QueryProductDetailsParams.newBuilder().setProductList(products.distinct().map { QueryProductDetailsParams.Product.newBuilder().setProductId(it).setProductType(BillingClient.ProductType.SUBS).build() }).build()
    billing.queryProductDetailsAsync(params){result,query->main.post {if(waiting){waiting=false;main.removeCallbacks(deadline);if(result.responseCode!=BillingClient.BillingResponseCode.OK)promise.reject("PLAY_PRODUCTS","Subscription offers could not be loaded (${result.responseCode}).",null) else action(query.productDetailsList)}}}
  }
  fun offers(context:Context,products:List<String>,promise:Promise){connection(context,promise){billing->details(billing,products,promise){items->
    val result=JSONArray()
    for(product in items) for(offer in product.subscriptionOfferDetails.orEmpty()) {
      val phases=offer.pricingPhases.pricingPhaseList
      val recurring=phases.lastOrNull { it.recurrenceMode==ProductDetails.RecurrenceMode.INFINITE_RECURRING }?:continue
      val period=when(recurring.billingPeriod){"P1M"->"monthly";"P1Y"->"yearly";else->continue}
      val description=phases.joinToString("; then "){phase->if(phase.priceAmountMicros==0L) "${periodLabel(phase.billingPeriod)} free" else "${phase.formattedPrice} every ${periodLabel(phase.billingPeriod)}"+(if(phase.billingCycleCount>0) " for ${phase.billingCycleCount} payment(s)" else " until cancelled")}
      result.put(JSONObject().put("id",listOf(product.productId,offer.basePlanId,offer.offerId?:"").joinToString("|")).put("productId",product.productId).put("basePlanId",offer.basePlanId).put("offerId",offer.offerId?:JSONObject.NULL).put("period",period).put("price",recurring.formattedPrice).put("priceMicros",recurring.priceAmountMicros).put("currency",recurring.priceCurrencyCode).put("description",product.description).put("trialDescription",description))
    }
    promise.resolve(result.toString())
  }}}
  fun purchase(activity:Activity,product:String,basePlan:String,offerId:String?,account:String,promise:Promise){
    connection(activity,promise){billing->details(billing,listOf(product),promise){items->main.post {
      if(pending!=null){promise.reject("PLAY_BUSY","A purchase is already in progress.",null);return@post}
      val detail=items.firstOrNull {it.productId==product}
      val offer=detail?.subscriptionOfferDetails?.firstOrNull {it.basePlanId==basePlan&&it.offerId==offerId}
      if(detail==null||offer==null){promise.reject("PLAY_OFFER_CHANGED","This offer changed. Refresh Google Play offers.",null);return@post}
      pending=promise;expectedProduct=product;expectedAccount=account
      val params=BillingFlowParams.newBuilder().setObfuscatedAccountId(account).setProductDetailsParamsList(listOf(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(detail).setOfferToken(offer.offerToken).build())).build()
      val result=billing.launchBillingFlow(activity,params)
      if(result.responseCode!=BillingClient.BillingResponseCode.OK)finishError("The purchase could not start (${result.responseCode}). Restore existing purchases or retry.") else main.postDelayed(timeout,300000)
    }}}
  }
  fun restore(context:Context,promise:Promise){connection(context,promise){billing->
    billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()){result,purchases->
      if(result.responseCode!=BillingClient.BillingResponseCode.OK)promise.reject("PLAY_RESTORE","Google Play purchases could not be read (${result.responseCode}).",null)
      else promise.resolve(JSONArray(purchases.map {purchaseJson(it)}).toString())
    }
  }}
  private fun purchaseJson(p:Purchase)=JSONObject().put("token",p.purchaseToken).put("state",if(p.purchaseState==Purchase.PurchaseState.PURCHASED) "purchased" else "pending").put("accountId",p.accountIdentifiers?.obfuscatedAccountId?:JSONObject.NULL)
  private fun periodLabel(period:String):String {val match=Regex("P(\\d+)([DWMY])").matchEntire(period)?:return period;val count=match.groupValues[1].toInt();val unit=when(match.groupValues[2]){"D"->"day";"W"->"week";"M"->"month";else->"year"};return "$count $unit"+(if(count==1) "" else "s")}
  fun destroy(){main.post {finishError("The store connection closed. Use restore if needed.");client?.endConnection();client=null}}
}
