import QRCode from 'qrcode';
import jsQR from 'jsqr';
window.LayerQR={make:text=>QRCode.toDataURL(text,{width:240,margin:2,errorCorrectionLevel:'M'}),decode:(data,width,height)=>jsQR(data,width,height)?.data||null};
