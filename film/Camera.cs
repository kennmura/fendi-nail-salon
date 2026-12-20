using System;

partial class Studio {
    static Texture entrance, room, table, macro, glove, gloveMask;
    static Texture softDoor,softRoom,softTable,softMacro,mistRoom,mistTable;
    static void load(){
        entrance=new Texture("entryFilm"); softDoor=entrance.blur(2);
        room=new Texture("salonFilm"); softRoom=room.blur(3); mistRoom=room.blur(10);
        table=new Texture("tableFilm");softTable=table.blur(4);mistTable=table.blur(16);
        macro=new Texture("detailFilm");softMacro=macro.blur(12);
        loadBrush();
    }
    // Monotone cubic dolly path defined by the projected size of the focal plane.
    static double[] mark={0,1.65,2.5,3.3,4.05,4.50,4.95,5.45,5.95,6.45,6.95,7.5,8.25,9.15,10};
    static double[] size={.508,.56,.638,.806,1.118,1.545,2.35,4.24,7.48,12.27,17.65,20.55,22.7,23.18,23.25};
    static double[] speed={.018,.051,.139,.285,.677,1.26,2.69,4.8,8.28,11.2,8.4,3.79,1.55,.14,0};
    static double magnification(double t){
        int a=0;
        while(a<mark.Length-2 && mark[a+1]<t)a++;
        double delta=mark[a+1]-mark[a], u=(t-mark[a])/delta, v=1-u;
        return size[a]+(size[a+1]-size[a])*u*u*(3-2*u)+delta*u*v*(v*speed[a]-u*speed[a+1]);
    }

    partial class Lens {
        readonly double t, mag, z, x0, y0, focal, ax, ay, ox, oy;
        readonly double co, si, turn, glassFocus, doorSoft, sun, lightRoom;
        readonly double approach, mid, near, rackA, rackB, tableSize, macroSize;
        public Lens(double seconds) {
            t=seconds;
            mag=magnification(t);
            // A single pinhole path threads the entrance and the two chairs. Positive y points down.
            z=1030-1030/mag;
            turn=smooth(1.84,3.84,t);
            co=Math.Cos(turn*1.574);si=Math.Sin(turn*1.574);
            glassFocus=smooth(.15,1.72,t);
            doorSoft=.26*(1-glassFocus)+.84*smooth(2.74,3.64,t);
            sun=smooth(0,2.6,t);
            approach=smooth(2.8,4.52,t);
            x0=-7+17*smooth(.35,2.8,t)-36*smooth(2.65,4.75,t)-20*smooth(4.75,5.8,t);
            y0=-3+4*sun+14*approach;
            focal=1030*(portrait?1.025-.095*approach:1);
            // Principal-point offset for the title-safe areas. Aim at the index nail.
            ax=portrait ? -22 + 11*turn - 85*smooth(5.35,7.8,t) :
                -48+232*smooth(3.65,5.16,t)-64*smooth(5.76,7.43,t);
            ay=portrait ? -15-101*smooth(3.88,5.52,t)-58*smooth(5.7,7.43,t) :
                -35+7*turn-16*smooth(4.18,7.49,t);
            ox=(ax+(46+x0)*mag*focal/1030)*smooth(1.6,3.98,t);
            oy=(ay+(1+y0)*mag*focal/1030)*smooth(1.2,3.92,t)-21*smooth(2.3,3.4,t)*smooth(4.32,3.62,t);
            lightRoom=.78+.22*smooth(2.1,4.12,t);
            mid=smooth(5.25,5.61,t);
            near=smooth(6.48,6.92,t);
            rackA=smooth(5.10,5.435,t)*smooth(5.75,5.435,t);
            rackB=smooth(6.34,6.70,t)*smooth(7.08,6.70,t);
            tableSize=mag*(portrait?.84:1)/4.8;
            macroSize=mag*(portrait?.746:1)/21.2;
            prepareHand();
        }

        // Evaluate glass doors in object space. The solid stiles and brass pulls
        // turn around the two outside hinges while transmitted light stays in world space.
        const double hinge=242, high=-254, low=389;
        int portal(double sx,double sy) {
            double dx=(sx-ox)/focal, dy=(sy-oy)/focal;
            double px=x0-z*dx, py=y0-z*dy;
            if(z<0 && (Math.Abs(px)>=hinge || py<=high || py>=low)){
                double u=843+px,v=470+py;
                if(py>low) {
                    double d=(low-y0)/dy;
                    double k=1040/(1040+z+d);
                    u=843+(x0+d*dx)*k;v=470+low*k;
                }
                u=Math.Min(1671,Math.Max(0,u));
                double bloom=smooth(958,910,v)*smooth(-5,20,v);
                int front=entrance.sample(u,v);
                // Tree shadows and reflected sunlight drift over stucco and shopfront panes.
                double softness=.1+.46*smooth(2.55,3.93,t);
                front=lerp(front,softDoor.sample(u,v),softness);
                double spark=smooth(98,0,Math.Abs(u+v*.38-535-970*sun));
                return shade(front,(1+spark*.058)*(.92+.08*bloom));
            }
            if(z<hinge && turn<.99995){
                double sign=px>=0?1:-1;
                double den=co+sign*si*dx;
                if(den>0.00001) {
                    double d=((hinge-sign*x0)*si-z*co)/den;
                    double panel=(hinge-sign*(x0+dx*d))*co+(z+d)*si;
                    double y=y0+d*dy;
                    if(d>0 && y>high && y<low && panel>=0 && panel<hinge+12*si) {
                        if(panel>=hinge)return panel-hinge<2*si ? 0x756343:0x2a281f;
                        double u=843+sign*(hinge-panel), v=y+470;
                        bool brass=panel>214 && panel<230 && y>-105 && y<278;
                        bool frame=panel<13 || panel>228 || y<-240 || y>364;
                        int tex=entrance.sample(u,v);
                        if(doorSoft>.001)tex=lerp(tex,softDoor.sample(u,v),doorSoft);
                        if(brass){
                            double spec=smooth(40,0,Math.Abs(y+82-264*sun-117*si));
                            double glint=smooth(3,0,Math.Abs(panel-219-5*si));
                            return light(tex,spec*(42+glint*50)+glint*13);
                        }
                        if(frame)return shade(tex,1-.16*si);
                        int inside=interior(sx,sy);
                        // Warm reflections, with increased reflectance at grazing angles.
                        double reflection=.93-.33*glassFocus+.22*si+.04*smooth(120,0,Math.Abs(v-315));
                        return shade(lerp(inside,tex,reflection),1-.20*si);
                    }
                }
            }
            return interior(sx,sy);
        }

        int interior(double sx,double sy) {
            double dx=(sx-ox)/focal, dy=(sy-oy)/focal;
            // Intersect the ceiling, oak floor, side walls and back wall. Project
            // the room photograph from a fixed secondary camera at the threshold.
            double floorD=dy>0?(390-y0)/dy:dy<0?(-486-y0)/dy:1e7;
            double sideD=dx>0?(949-x0)/dx:dx<0?(-949-x0)/dx:1e7;
            double backD=Math.Min(2380-z,Math.Min(sideD,floorD));
            double horizon=367+98*(1-smooth(3.69,4.89,t));
            double u=836+(x0+dx*(1030-z)),v=horizon+(y0+dy*(1030-z));
            double wx=Math.Abs(u-830);
            double furniture=smooth(554,330,wx);
            // Table front is closer than the sitters. Reduce parallax where the
            // lens is already inside the front edge and focused on their hands.
            double depth=1170-35*smooth(310,388,wx);
            double cameraBlend=1-smooth(3.78,4.86,t);
            double worldD=depth+(backD+z-depth)*(1-furniture)*.32;
            double hitD=(1030-z)+(worldD-1030)*cameraBlend;
            u=836+(x0+dx*hitD)*1030/(hitD+z);
            v=horizon+(y0+dy*hitD)*1030/(hitD+z);
            if(u<115)u=115/(1+(115-u)/115);
            if(u>1556)u=1671-115/(1+(u-1556)/115);
            if(v>764) {
                double d=v-764,k=175/(175+d);
                v=764+d*k;
                u=836+(u-836)*(1-.37*(1-k));
            }
            double ceiling=smooth(2,-46,v);
            if(v<0)v=-v*.027;
            double radius=sq((u-790)/294)+sq((v-366)/230);
            double defocus=.9*rackA+.45*smooth(3.73,4.95,t)*smooth(.42,2.2,radius);
            if(t<2.12)defocus+=.54*(1-glassFocus);
            int c=room.sample(u,v);
            if(ceiling>.001)c=lerp(c,0x9c7953,ceiling*.84);
            if(defocus>.002)c=lerp(c,softRoom.sample(u,v),defocus);
            if(rackA>.01)c=lerp(c,mistRoom.sample(u,v),rackA*.74);
            return lightRoom>.9999?c:shade(c,lightRoom);
        }

        int bench(double sx,double sy) {
            double u=(sx-ax)/tableSize, v=(sy-ay)/tableSize;
            // Tilted oak tabletop and the projecting fan of swatches pass under
            // the lens before the near edge of the folded towel comes into focus.
            double dolly=smooth(5.35,6.39,t);
            double bottles=smooth(-185,-267,u);
            double drift=dolly*((1-bottles)*clip((v-65)/392)+bottles);
            double offhand=smooth(-56,-416,u)*smooth(120,-36,v);
            double q=1-drift*.108;
            u=u*q+800-3*dolly*offhand;
            v=v*q+424-3.7*dolly*offhand;
            if(u<0)u=-u*.08;else if(u>1671)u=1671-(u-1671)*.1;
            if(v<0)v=-v*.18;else if(v>910)v=910+29*(v-910)/(v-881);
            double bloom=Math.Max(rackA,rackB);
            double focus=smooth(92,345,Math.Abs(v-423))*dolly;
            int c=table.sample(u,v);
            c=lerp(c,softTable.sample(u,v),bloom+focus*.78);
            if(bloom>.01)c=lerp(c,mistTable.sample(u,v),bloom*.86);
            return c;
        }
        public int pixel(double sx, double sy) {
            if(mid<=0)return portal(sx,sy);
            if(mid<1)return lerp(interior(sx,sy),bench(sx,sy),mid);
            if(near<=0)return bench(sx,sy);
            int c=manicure(sx,sy);
            if(near<1)return lerp(bench(sx,sy),c,near);
            return c;
        }
    }
}
