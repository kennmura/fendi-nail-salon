using System;
using System.Drawing;

partial class Studio {
    static Texture capSoft,maskSoft,linen;
    static void loadBrush() {
        glove=new Texture("glassBrush");
        gloveMask=new Texture(new Bitmap("source/glassBrush.png"),true);
        capSoft=glove.blur(3); maskSoft=gloveMask.blur(3);
        linen=new Texture("silk").blur(6);
    }
    partial class Lens {
        double pitchX,pitchY,rollC,rollS,turnHand,travel,lean,pressure,lift,sweep;
        double pointX,pointY,axisX,axisY,flare,glint,brScale;
        void prepareHand(){
            travel=smooth(7.02,8.38,t);
            lift=smooth(8.32,8.96,t);
            pressure=smooth(6.87,7.23,t)*smooth(8.45,8.16,t);
            turnHand=smooth(8.32,9.2,t);
            sweep=smooth(8.25,9.27,t);
            double roll=.075*turnHand;
            rollC=Math.Cos(roll);rollS=Math.Sin(roll);
            pitchX=7.1*turnHand;pitchY=-13*turnHand;
            // Follow a convex arc over the nail, flattening and spreading the
            // bristles with normal force. The upward release clears the tip.
            double altitude=16*(1-smooth(6.72,7.035,t))+lift*524;
            double bend=10*pressure*Math.Sin(Math.PI*travel);
            pointX=829-117*travel-.64*altitude-190*lift;
            pointY=408+135*travel-altitude-bend;
            lean=.08-.26*travel+.16*lift;
            axisX=Math.Cos(lean);axisY=Math.Sin(lean);
            brScale=.568+.018*travel+.11*lift;
            flare=16+90*sweep;
            glint=190-117*travel;
        }
        int applicator(int under, double x,double y){
            double ux=(x-pointX)/brScale,uy=(y-pointY)/brScale;
            if(ux>260 || uy>280 || lift>=1)return under;
            double bx=axisX*ux+axisY*uy,by=-axisY*ux+axisX*uy;
            double across=(bx-by)*.707107, along=(bx+by)*.707107;
            if(along>39)return under;
            if(along>-240){
                // Compress the wet fibres back toward the ferrule under load.
                double contact=pressure*smooth(-238,-10,along);
                double delta=contact*across*.123;
                bx+=delta+contact*6;by-=delta+contact*6;
            }
            double u=1073+bx,v=1163+by;
            double corner=smooth(-730,-1110,along);
            double blur=Math.Max(rackB,Math.Max(corner,.54*smooth(-212,-600,along)));
            if(v>1251 || u>1251)return under;
            if(u<0){v-=u*.14;u=167*(-u)/(360-u);}
            if(v<0)v=-v*.13;
            double opacity=(gloveMask.sample(u,v)&255)/255.0;
            if(blur>0)opacity+=((maskSoft.sample(u,v)&255)/255.0-opacity)*blur;
            if(opacity<.03)return under;
            int c=glove.sample(u,v);
            if(blur>.001)c=lerp(c,capSoft.sample(u,v),blur);
            if(along<-642 && along>-1090 && Math.Abs(across)<170){
                double sheen=smooth(43,0,Math.Abs(across-glint+70))*smooth(-642,-670,along);
                c=light(c,sheen*24);
            }
            if(along<-208 && along>-633) opacity*=.94;
            return lerp(under,c,clip(opacity*1.10-.067));
        }
        // Approximate the nail bed with an elliptical dome. Tangential and
        // transverse coordinates control the reflected strip light and wet edge.
        int varnish(int c,double x,double y,double length,double radius,double phase) {
            double a=(-.662*x+.7495*y)/length,b=(.7495*x+.662*y)/radius;
            double edge=sq(a)+sq(b);
            if(edge>1.02)return c;
            double alpha=smooth(.98,.71,edge);
            if(phase==0 && travel>0) {
                double layer=smooth(-.76,-.53,a)*smooth(travel*1.52-.62,travel*1.52-.78,a)*smooth(.81,.55,Math.Abs(b));
                c=lerp(c,light(c,9),alpha*layer);
            }
            double u=b+.12*sq(a)+(.03+phase*.37)*a+.93-1.92*sweep+phase;
            if(sweep>0 && sweep<1){
                double spec=smooth(.09,.025,Math.Abs(u))*smooth(.804,.21,Math.Abs(a-.03));
                double halo=smooth(.38,.06,Math.Abs(u))*.115;
                double strength=alpha*(spec*.60+halo)*smooth(0,.29,sweep)*smooth(1,.76,sweep)*(1+.92*phase);
                double foil=smooth(139,183,c>>8&255)*smooth(53,85,((c>>8)&255)-(c&255))*smooth(.35,.04,Math.Abs(u));
                c=lerp(c,0xfffaf1,strength);
                if(foil>.001)c=light(c,alpha*66*foil);
            }
            return c;
        }

        int manicure(double sx,double sy){
            // Inverse perspective mapping of the rotating hand in the macro lens.
            double px=(sx-ax)/macroSize-pitchX,py=(sy-ay)/macroSize-pitchY;
            double depth=1+.000072*turnHand*px-.000064*turnHand*py;
            double u=(px*rollC-py*rollS)/depth+774, v=(py*rollC+px*rollS)/depth+470;
            double silhouette=smooth(760,1690,u)*smooth(685,190,v);
            u+=12*turnHand*silhouette;
            double x=u,y=v;
            double defocus=rackB;
            if(x<60){defocus=Math.Max(defocus,smooth(60,-60,x)); if(x<0)x=-.24*x;}
            if(x>1628){defocus=Math.Max(defocus,smooth(1628,1710,x)); if(x>1671)x=1671-.22*(x-1671);}
            if(y<28){defocus=Math.Max(defocus,smooth(28,-22,y)); if(y<0)y=-.06*y;}
            if(y>869){
                defocus=Math.Max(defocus,smooth(869,943,y));
                if(y>937) y=937-.18*(y-937);
            }
            int c=macro.sample(x,y);
            if(defocus>.001)c=lerp(c,softMacro.sample(x,y),defocus);
            if(v>906)c=lerp(c,linen.sample(465+(u-860)*.65,1030+(v-916)*.87),smooth(906,1098,v)*.94);
            if(u>655 && u<873 && v>359 && v<590)c=varnish(c,u-774,v-470,114,61,0);
            if(u>833 && u<1034 && v>586 && v<810)c=varnish(c,u-934,v-692,113,60,-.22);
            if(u>995 && u<1183 && v>675 && v<885)c=varnish(c,u-1085,v-783,102,56,-.41);
            if(u>1271 && u<1453 && v>656 && v<841)c=varnish(c,u-1355,v-751,102,54,-.45);
            if(lift<1) {
                double dx=u-pointX,dy=v-pointY;
                if(dx<140 && dy<190){
                    double k=sq((dx+dy+21)/74)+sq((dx-dy+18)/64);
                    if(k<1.4)c=shade(c,1-.25*smooth(1.4,0,k)*(1-lift));
                    double capShade=sq((dx+237)/201)+sq((dy+234)/202);
                    if(capShade<1.5)c=shade(c,1-.125*smooth(1.5,0,capShade));
                    c=applicator(c,u,v);
                }
            }
            return c;
        }
    }
}
