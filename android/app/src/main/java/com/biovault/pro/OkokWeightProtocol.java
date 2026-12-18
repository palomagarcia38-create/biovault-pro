package com.biovault.pro;

import java.util.Locale;

/** Decoder for the broadcast-only Yoda1 layout. No composition estimates.
 * Android exposes the first two manufacturer bytes as a little-endian ID.
 * The remaining 13 bytes contain hundredths of kg, an unvalidated
 * impedance-like field, two reserved bytes, status and the device address.
 */
final class OkokWeightProtocol {
  static final int IDLE_OR_MEASURING=0x24, STABLE=0x25;
  static final class Frame {
    final String address;
    final int hundredths, status;
    Frame(String address,int hundredths,int status){
      this.address=address;this.hundredths=hundredths;this.status=status;
    }
  }
  static Frame decode(String name,String radioAddress,int manufacturerId,byte[] data){
    if(!"Yoda1".equalsIgnoreCase(name)||radioAddress==null||(manufacturerId&255)!=0xc0||data==null||data.length!=13)return null;
    int status=data[6]&255;
    if(status!=IDLE_OR_MEASURING&&status!=STABLE)return null;
    int weight=((data[0]&255)<<8)|(data[1]&255);
    if(weight>50000||(status==STABLE&&weight<100))return null;
    StringBuilder address=new StringBuilder();
    for(int i=7;i<13;i++){
      if(i>7)address.append(':');
      address.append(String.format(Locale.ROOT,"%02X",data[i]&255));
    }
    String a=address.toString();
    if("00:00:00:00:00:00".equals(a)||!a.equalsIgnoreCase(radioAddress))return null;
    return new Frame(a,weight,status);
  }

  /** A new nonfinal frame and repeated final values are required per session. */
  static final class StableReading {
    private boolean armed,finished;
    private String address;
    private int candidate=-1,count;
    private long first,last;
    int accept(Frame frame,long nowMs){
      if(frame==null||finished)return 0;
      if(address==null)address=frame.address;
      if(!address.equals(frame.address))return 0;
      if(frame.status==IDLE_OR_MEASURING){
        armed=true;candidate=-1;count=0;return 0;
      }
      if(!armed)return 0;
      if(candidate!=frame.hundredths||nowMs<last||nowMs-last>1500){
        candidate=frame.hundredths;count=1;first=nowMs;last=nowMs;return 0;
      }
      // Avoid counting multiple callbacks at the same instant.
      if(nowMs<=last)return 0;
      count++;last=nowMs;
      if(count>=3&&nowMs-first>=180){finished=true;return candidate;}
      return 0;
    }
  }
}
