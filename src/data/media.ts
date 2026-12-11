import heroLabImg from '../assets/images/nigine_hero_lab_1796993559968.jpg';
import powerSolarImg from '../assets/images/nigine_power_solar_1796993560345.jpg';
import civilSiteImg from '../assets/images/nigine_civil_site_1796993560896.jpg';
import mechanicalShopImg from '../assets/images/nigine_mechanical_shop_1796993563840.jpg';
import campusMeetupImg from '../assets/images/nigine_campus_meetup_1796993562984.jpg';
import embeddedPcbImg from '../assets/images/nigine_embedded_pcb_1796993563993.jpg';

export const MEDIA = {
  heroLab: {
    src: heroLabImg,
    alt: 'Nigerian university engineering students assembling circuits and testing signals on an oscilloscope in the electronics lab',
    width: 1408,
    height: 768,
  },
  powerSolar: {
    src: powerSolarImg,
    alt: 'Electrical engineering students measuring output on a campus rooftop solar photovoltaic array and inverter rack',
    width: 1152,
    height: 896,
  },
  civilSite: {
    src: civilSiteImg,
    alt: 'Civil engineering undergraduates in safety helmets reviewing structural blueprints next to steel rebar at a Lagos bridge site',
    width: 1152,
    height: 896,
  },
  mechanicalShop: {
    src: mechanicalShopImg,
    alt: 'Mechanical engineering student machining a steel shaft on a centre lathe inside the ABU fabrication workshop',
    width: 1152,
    height: 896,
  },
  campusMeetup: {
    src: campusMeetupImg,
    alt: 'Engineering students from UNILAG and NAU collaborating around laptops and a rover prototype at a campus buildathon',
    width: 1408,
    height: 768,
  },
  embeddedPcb: {
    src: embeddedPcbImg,
    alt: 'Close-up of oscilloscope probes and a digital multimeter measuring voltage on a custom microcontroller circuit board',
    width: 1152,
    height: 896,
  },
} as const;
