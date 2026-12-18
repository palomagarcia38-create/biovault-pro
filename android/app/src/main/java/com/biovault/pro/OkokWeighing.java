package com.biovault.pro;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.SparseArray;
import java.util.Locale;

/** Foreground, user-initiated acquisition; pairing is local and per account.
 * No measurement or device identifier is uploaded by the native scanner.
 */
final class OkokWeighing {
  static final int PERMISSIONS=72;
  interface Listener { void onResult(String token,int hundredths,String status); }
  private final Activity activity;
  private final Listener listener;
  private final SharedPreferences prefs;
  private final Handler handler=new Handler(Looper.getMainLooper());
  private BluetoothLeScanner scanner;
  private ScanCallback callback;
  private AlertDialog dialog;
  private String accountKey,token,paired;
  private OkokWeightProtocol.StableReading stable;
  private long scanStarted;
  private String lastMessage;
  private int scanEpoch;
  private final Runnable timeout=()->finish(0,"Nenhuma pesagem nova estabilizada. Aguarde a balança zerar e tente novamente.");

  OkokWeighing(Activity activity,Listener listener){
    this.activity=activity;this.listener=listener;
    prefs=activity.getSharedPreferences("okok_weight_pairing",Context.MODE_PRIVATE);
  }
  private boolean allowed(String permission){return activity.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;}
  void start(String uid,String request){
    if(request==null||request.length()>80)return;
    if(uid==null||uid.isEmpty()||uid.length()>128){listener.onResult(request,0,"Entre na sua conta para salvar a pesagem.");return;}
    if(token!=null){listener.onResult(request,0,"Já existe uma pesagem Bluetooth em andamento.");return;}
    token=request;accountKey="scale_"+uid;paired=prefs.getString(accountKey,null);
    if(Build.VERSION.SDK_INT>=31){
      if(!allowed(Manifest.permission.BLUETOOTH_SCAN)||!allowed(Manifest.permission.BLUETOOTH_CONNECT)){
        activity.requestPermissions(new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT},PERMISSIONS);return;
      }
    }else if(!allowed(Manifest.permission.ACCESS_FINE_LOCATION)){
      activity.requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION},PERMISSIONS);return;
    }
    scan();
  }
  void permissionResult(boolean granted){
    if(token==null)return;
    if(granted)scan();else finish(0,"Permissão Bluetooth não concedida.");
  }
  private void closeDialog(){
    if(dialog!=null){dialog.dismiss();dialog=null;}
  }
  private void stopScan(){
    scanEpoch++;handler.removeCallbacks(timeout);
    if(scanner!=null&&callback!=null){try{scanner.stopScan(callback);}catch(Exception ignored){}}
    scanner=null;callback=null;
  }
  void cancel(){if(token!=null)finish(0,"Pesagem Bluetooth cancelada.");}
  private void finish(int hundredths,String status){
    if(token==null)return;
    String request=token;
    token=null;accountKey=null;paired=null;stable=null;
    stopScan();closeDialog();
    listener.onResult(request,hundredths,status);
  }
  private void scan(){
    if(token==null||activity.isFinishing())return;
    stopScan();closeDialog();stable=new OkokWeightProtocol.StableReading();lastMessage=null;
    try{
      BluetoothManager manager=(BluetoothManager)activity.getSystemService(Context.BLUETOOTH_SERVICE);
      BluetoothAdapter adapter=manager==null?null:manager.getAdapter();
      if(adapter==null||!adapter.isEnabled()){finish(0,"Ative o Bluetooth e tente novamente.");return;}
      scanner=adapter.getBluetoothLeScanner();
      if(scanner==null){finish(0,"Bluetooth LE indisponível.");return;}
      AlertDialog.Builder builder=new AlertDialog.Builder(activity)
        .setTitle(paired==null?"Localizar sua balança":"Pesando por Bluetooth")
        .setMessage(paired==null?"Ative a balança Yoda1 mantendo o aparelho próximo. Confirme a balança uma única vez.":"Desça da balança, aguarde zerar e suba. Seu peso será salvo automaticamente ao estabilizar. Somente uma pesagem por busca.")
        .setNegativeButton("Cancelar",(d,w)->cancel()).setOnCancelListener(d->cancel());
      if(paired!=null)builder.setNeutralButton("Trocar balança",(d,w)->{
        prefs.edit().remove(accountKey).apply();paired=null;scan();
      });
      dialog=builder.create();dialog.show();
      final int generation=scanEpoch;
      callback=new ScanCallback(){
        @Override public void onScanResult(int type,ScanResult result){handler.post(()->{if(generation==scanEpoch)inspect(result);});}
        @Override public void onScanFailed(int error){handler.post(()->{if(generation==scanEpoch)finish(0,"Falha Bluetooth ("+error+"). Tente novamente.");});}
      };
      scanStarted=SystemClock.elapsedRealtimeNanos();
      scanner.startScan(null,new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),callback);
      handler.postDelayed(timeout,60000);
    }catch(Exception e){finish(0,"Não foi possível iniciar a pesagem Bluetooth.");}
  }
  private void inspect(ScanResult result){
    if(token==null||scanner==null||result.getTimestampNanos()<scanStarted)return;
    ScanRecord record=result.getScanRecord();
    if(record==null)return;
    String address;
    try{address=result.getDevice().getAddress();}catch(SecurityException e){finish(0,"Permissão Bluetooth indisponível.");return;}
    SparseArray<byte[]> data=record.getManufacturerSpecificData();
    if(data==null)return;
    for(int i=0;i<data.size();i++){
      OkokWeightProtocol.Frame f=OkokWeightProtocol.decode(record.getDeviceName(),address,data.keyAt(i),data.valueAt(i));
      if(f==null)continue;
      if(paired==null){choose(f.address);return;}
      if(!paired.equalsIgnoreCase(f.address))continue;
      int weight=stable.accept(f,result.getTimestampNanos()/1000000L);
      if(weight>0){finish(weight,"Peso estabilizado.");return;}
      if(dialog!=null){
        String m=f.status==OkokWeightProtocol.IDLE_OR_MEASURING?
          (f.hundredths==0?"Balança pronta. Suba e aguarde o peso estabilizar.":"Medindo. Aguarde a estabilização."):
          "Leitura: "+String.format(Locale.forLanguageTag("pt-BR"),"%.2f",f.hundredths/100.0)+" kg. Aguardando medição nova e estável.";
        if(!m.equals(lastMessage)){lastMessage=m;dialog.setMessage(m);}
      }
    }
  }
  private void choose(String address){
    stopScan();closeDialog();
    String suffix=address.substring(Math.max(0,address.length()-8));
    dialog=new AlertDialog.Builder(activity).setTitle("Balança Yoda1 encontrada")
      .setMessage("Final Bluetooth: "+suffix+". Se for a sua balança, vincule-a a esta conta. Depois, aguarde a balança zerar e suba novamente.")
      .setPositiveButton("Usar esta balança",(d,w)->{
        paired=address;prefs.edit().putString(accountKey,paired).apply();scan();
      }).setNegativeButton("Cancelar",(d,w)->cancel())
      .setOnCancelListener(d->cancel()).create();
    dialog.show();
  }
}
