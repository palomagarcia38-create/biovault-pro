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
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.SparseArray;
import java.util.LinkedHashMap;
import java.util.Locale;

/** Experimental foreground-only protocol discovery. Never writes measurements. */
final class OkokDiscovery {
  static final int PERMISSIONS=71;
  private final Activity activity;
  private final Handler handler=new Handler(Looper.getMainLooper());
  private final LinkedHashMap<String,String> frames=new LinkedHashMap<>();
  private BluetoothLeScanner scanner;
  private AlertDialog dialog;
  private boolean running;
  private final Runnable timeout=()->finishScan("Busca concluída.");
  OkokDiscovery(Activity activity){this.activity=activity;}
  private boolean granted(String permission){return activity.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;}
  void start(){
    if(running)return;
    if(Build.VERSION.SDK_INT>=31){
      if(!granted(Manifest.permission.BLUETOOTH_SCAN)||!granted(Manifest.permission.BLUETOOTH_CONNECT)){
        activity.requestPermissions(new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT},PERMISSIONS);return;
      }
    }else if(!granted(Manifest.permission.ACCESS_FINE_LOCATION)){
      activity.requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION},PERMISSIONS);return;
    }
    try{
      BluetoothManager manager=(BluetoothManager)activity.getSystemService(Context.BLUETOOTH_SERVICE);
      BluetoothAdapter adapter=manager==null?null:manager.getAdapter();
      if(adapter==null||!adapter.isEnabled()){message("Ative o Bluetooth antes de procurar a balança.");return;}
      scanner=adapter.getBluetoothLeScanner();
      if(scanner==null){message("Bluetooth LE indisponível.");return;}
      frames.clear();running=true;
      dialog=new AlertDialog.Builder(activity).setTitle("Diagnóstico OKOK · CT-8241")
        .setMessage("Feche o OKOK, suba descalça na balança e aguarde até a medição terminar. A busca dura 40 segundos. Nenhuma pesagem será salva nesta etapa.")
        .setNegativeButton("Cancelar",(d,w)->stop()).setOnCancelListener(d->stop()).create();
      dialog.show();
      scanner.startScan(null,new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),callback);
      handler.postDelayed(timeout,40000);
    }catch(Exception e){stop();message("Não foi possível iniciar a busca Bluetooth.");}
  }
  private final ScanCallback callback=new ScanCallback(){
    @Override public void onScanResult(int type,ScanResult result){handler.post(()->inspect(result));}
    @Override public void onScanFailed(int code){handler.post(()->finishScan("Falha Bluetooth: "+code));}
  };
  private void inspect(ScanResult result){
    if(!running)return;
    ScanRecord record=result.getScanRecord();if(record==null)return;
    String name=record.getDeviceName();if(name==null)name="";
    String lower=name.toLowerCase(Locale.ROOT);
    boolean candidate=lower.contains("okok")||lower.contains("chipsea")||lower.contains("scale")||lower.startsWith("yoda")||lower.equals("adv");
    SparseArray<byte[]> data=record.getManufacturerSpecificData();
    StringBuilder payload=new StringBuilder();
    for(int i=0;i<data.size();i++){
      int id=data.keyAt(i);byte[] value=data.valueAt(i);
      // Android splits the first two manufacturer bytes into an ID. The low byte
      // can be a Chipsea frame marker; this is discovery only, not a decoder.
      int low=id&255;
      if(low==0xc0||low==0xca||low==0xff)candidate=true;
      payload.append(String.format(Locale.ROOT,"%04X:",id));
      for(byte b:value)payload.append(String.format(Locale.ROOT,"%02X",b&255));
      // Diagnostic hypothesis only; variant and encryption remain unverified on CT-8241.
      if(low==0xc0&&value.length==13){
        int weightRaw=((value[0]&255)<<8)|(value[1]&255);
        int impedanceRaw=((value[2]&255)<<8)|(value[3]&255);
        boolean finalFlag=(value[5]&1)!=0;
        double kg=weightRaw/100.0, ohm=impedanceRaw/10.0;
        if(finalFlag&&kg>=10&&kg<=250&&ohm>=100&&ohm<=1500){
          payload.append(String.format(Locale.ROOT," [hipótese C0: %.2f kg; %.1f ohm; final]",kg,ohm));
        }
      }
      payload.append(' ');
    }
    String services=String.valueOf(record.getServiceUuids());
    if(services.contains("0000fff0")||services.contains("0000ffb0")||services.contains("0000181b")||services.contains("0000181d"))candidate=true;
    if(!candidate)return;
    String line="Nome: "+(name.isEmpty()?"sem nome":name)+" | Serviços: "+services+" | Fabricante: "+payload;
    if(frames.size()<100)frames.put(line,line);
  }
  void stop(){
    running=false;handler.removeCallbacks(timeout);
    if(scanner!=null){try{scanner.stopScan(callback);}catch(Exception ignored){}scanner=null;}
    if(dialog!=null){dialog.dismiss();dialog=null;}
  }
  private void finishScan(String status){
    if(!running)return;
    stop();if(activity.isFinishing())return;
    if(frames.isEmpty()){message(status+" Nenhum sinal candidato identificado. Confira o modelo da balança.");return;}
    String report=String.join("\n",frames.values());
    new AlertDialog.Builder(activity).setTitle("Sinais Bluetooth candidatos")
      .setMessage(status+" "+frames.size()+" quadro(s) encontrado(s). A compatibilidade ainda precisa ser validada. O relatório pode conter identificadores e dados de medição; compartilhe apenas se desejar.")
      .setPositiveButton("Copiar diagnóstico",(d,w)->{
        ClipboardManager clipboard=(ClipboardManager)activity.getSystemService(Context.CLIPBOARD_SERVICE);
        if(clipboard!=null)clipboard.setPrimaryClip(ClipData.newPlainText("Diagnóstico OKOK",report));
      }).setNegativeButton("Fechar",null).show();
  }
  private void message(String text){if(!activity.isFinishing())new AlertDialog.Builder(activity).setTitle("Balança OKOK").setMessage(text).setPositiveButton("OK",null).show();}
}
