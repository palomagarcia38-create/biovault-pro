package com.biovault.pro;

/** Synthetic protocol vectors; no personal measurements or device IDs. */
final class OkokWeightProtocolTest {
  private static final String DEVICE="01:23:45:67:89:AB";
  private static final String OTHER="01:23:45:67:89:AC";
  private static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
  private static byte[] packet(int weight,int status,int last){
    return new byte[]{(byte)(weight>>8),(byte)weight,0x13,(byte)0x88,0,0,(byte)status,1,0x23,0x45,0x67,(byte)0x89,(byte)last};
  }
  private static OkokWeightProtocol.Frame frame(int weight,int status){
    return OkokWeightProtocol.decode("Yoda1",DEVICE,0x07c0,packet(weight,status,0xab));
  }
  public static void main(String[] args){
    OkokWeightProtocol.Frame ready=frame(0,0x24),measured=frame(8125,0x25);
    check(ready!=null&&ready.hundredths==0,"idle frame");
    check(measured!=null&&measured.hundredths==8125,"exact hundredths kg");
    check(OkokWeightProtocol.decode("Yoda1",DEVICE,0x06c0,packet(8099,0x25,0xab)).hundredths==8099,"varying manufacturer high byte");
    check(OkokWeightProtocol.decode("Other",DEVICE,0x07c0,packet(8125,0x25,0xab))==null,"other name");
    check(OkokWeightProtocol.decode("Yoda1",OTHER,0x07c0,packet(8125,0x25,0xab))==null,"different device");
    check(OkokWeightProtocol.decode("Yoda1",DEVICE,0x07ca,packet(8125,0x25,0xab))==null,"different packet format");
    check(frame(8125,0x26)==null,"unknown status");
    check(frame(0,0x25)==null,"zero final weight");
    check(frame(50001,0x25)==null,"out of range weight");
    check(OkokWeightProtocol.decode("Yoda1",DEVICE,0x07c0,new byte[3])==null,"truncated");
    OkokWeightProtocol.StableReading gate=new OkokWeightProtocol.StableReading();
    check(gate.accept(measured,10)==0&&gate.accept(measured,110)==0&&gate.accept(measured,210)==0,"stale final packets");
    check(gate.accept(ready,300)==0,"fresh start");
    check(gate.accept(measured,400)==0,"first final");
    check(gate.accept(measured,400)==0,"same callback timestamp");
    check(gate.accept(measured,500)==0,"second final");
    check(gate.accept(measured,600)==8125,"third final");
    check(gate.accept(measured,700)==0,"no duplicate");
    gate=new OkokWeightProtocol.StableReading();
    gate.accept(ready,0);gate.accept(measured,100);gate.accept(frame(8050,0x25),200);
    check(gate.accept(frame(8050,0x25),300)==0,"difference resets stability");
    check(gate.accept(frame(8050,0x25),400)==8050,"changed weight stabilized");
    gate=new OkokWeightProtocol.StableReading();
    gate.accept(ready,0);gate.accept(measured,100);gate.accept(measured,200);
    check(gate.accept(measured,2000)==0,"long gap resets stability");
    System.out.println("OKOK protocol: all synthetic cases passed");
  }
}
