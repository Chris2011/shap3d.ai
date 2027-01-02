import { exportClass, type ElementClass, type TypeClass } from './ifcClasses';

/**
 * How the element classes of ifcClasses.ts are written in IFC 2x3, which knows fewer of them: a pump is an
 * IfcFlowMovingDevice there, and only its type (IfcPumpType) says that it is a pump. Generated from the two
 * schemas in web-ifc.
 */
// i18n-ignore-start – IFC class names and values
const STANDS_FOR: Record<string, string> = {
  IfcDistributionControlElement:
    'IfcActuator IfcAlarm IfcController IfcFlowInstrument IfcProtectiveDeviceTrippingUnit IfcSensor IfcUnitaryControlElement',
  IfcFlowTerminal:
    'IfcAirTerminal IfcAudioVisualAppliance IfcCommunicationsAppliance IfcElectricAppliance IfcFireSuppressionTerminal IfcLamp IfcLightFixture IfcMedicalDevice IfcOutlet IfcSanitaryTerminal IfcSpaceHeater IfcStackTerminal IfcWasteTerminal',
  IfcFlowController:
    'IfcAirTerminalBox IfcDamper IfcElectricDistributionBoard IfcElectricTimeControl IfcFlowMeter IfcProtectiveDevice IfcSwitchingDevice IfcValve',
  IfcEnergyConversionDevice:
    'IfcAirToAirHeatRecovery IfcBoiler IfcBurner IfcChiller IfcCoil IfcCondenser IfcCooledBeam IfcCoolingTower IfcElectricGenerator IfcElectricMotor IfcEngine IfcEvaporativeCooler IfcEvaporator IfcHeatExchanger IfcHumidifier IfcMotorConnection IfcSolarDevice IfcTransformer IfcTubeBundle IfcUnitaryEquipment',
  IfcFlowFitting: 'IfcCableCarrierFitting IfcCableFitting IfcDuctFitting IfcJunctionBox IfcPipeFitting',
  IfcFlowSegment: 'IfcCableCarrierSegment IfcCableSegment IfcDuctSegment IfcPipeSegment',
  IfcBuildingElementProxy: 'IfcChimney IfcCivilElement IfcGeographicElement IfcShadingDevice',
  IfcFlowMovingDevice: 'IfcCompressor IfcFan IfcPump',
  IfcFlowTreatmentDevice: 'IfcDuctSilencer IfcFilter IfcInterceptor',
  IfcFlowStorageDevice: 'IfcElectricFlowStorageDevice IfcTank',
  IfcFurnishingElement: 'IfcFurniture IfcSystemFurnitureElement',
  IfcDiscreteAccessory: 'IfcVibrationIsolator',
};
const WRITTEN_AS = new Map(Object.entries(STANDS_FOR).flatMap(([name, classes]) => classes.split(' ').map((source) => [source, name])));

/** classes with other than the eight attributes all elements have */
const ATTRIBUTES: Record<string, number> = {
  IfcBuildingElementProxy: 9,
  IfcCovering: 9,
  IfcDistributionControlElement: 9,
  IfcDoor: 10,
  IfcElementAssembly: 10,
  IfcFooting: 9,
  IfcMechanicalFastener: 10,
  IfcPile: 10,
  IfcRailing: 9,
  IfcRamp: 9,
  IfcRoof: 9,
  IfcSlab: 9,
  IfcStair: 9,
  IfcStairFlight: 12,
  IfcTransportElement: 11,
  IfcWindow: 10,
};

/** where the predefined type of an element sits (for roofs, stairs and ramps: the shape) – the others have it only on their type */
const PREDEFINED_AT: Record<string, number> = {
  IfcCovering: 8,
  IfcElementAssembly: 9,
  IfcFooting: 8,
  IfcPile: 8,
  IfcRailing: 8,
  IfcRamp: 8,
  IfcRoof: 8,
  IfcSlab: 8,
  IfcStair: 8,
  IfcTransportElement: 8,
};

/** the predefined types of a class, next to NOTDEFINED and USERDEFINED */
const PREDEFINED: Record<string, string> = {
  IfcActuator: 'ELECTRICACTUATOR HANDOPERATEDACTUATOR HYDRAULICACTUATOR PNEUMATICACTUATOR THERMOSTATICACTUATOR',
  IfcAirTerminal: 'GRILLE REGISTER DIFFUSER EYEBALL IRIS LINEARGRILLE LINEARDIFFUSER',
  IfcAirTerminalBox: 'CONSTANTFLOW VARIABLEFLOWPRESSUREDEPENDANT VARIABLEFLOWPRESSUREINDEPENDANT',
  IfcAirToAirHeatRecovery:
    'FIXEDPLATECOUNTERFLOWEXCHANGER FIXEDPLATECROSSFLOWEXCHANGER FIXEDPLATEPARALLELFLOWEXCHANGER ROTARYWHEEL RUNAROUNDCOILLOOP HEATPIPE TWINTOWERENTHALPYRECOVERYLOOPS THERMOSIPHONSEALEDTUBEHEATEXCHANGERS THERMOSIPHONCOILTYPEHEATEXCHANGERS',
  IfcAlarm: 'BELL BREAKGLASSBUTTON LIGHT MANUALPULLBOX SIREN WHISTLE',
  IfcBeam: 'BEAM JOIST LINTEL T_BEAM',
  IfcBoiler: 'WATER STEAM',
  IfcBuildingElementProxy: '',
  IfcCableCarrierFitting: 'BEND CROSS REDUCER TEE',
  IfcCableCarrierSegment: 'CABLELADDERSEGMENT CABLETRAYSEGMENT CABLETRUNKINGSEGMENT CONDUITSEGMENT',
  IfcCableSegment: 'CABLESEGMENT CONDUCTORSEGMENT',
  IfcChiller: 'AIRCOOLED WATERCOOLED HEATRECOVERY',
  IfcCoil: 'DXCOOLINGCOIL WATERCOOLINGCOIL STEAMHEATINGCOIL WATERHEATINGCOIL ELECTRICHEATINGCOIL GASHEATINGCOIL',
  IfcColumn: 'COLUMN',
  IfcCompressor:
    'DYNAMIC RECIPROCATING ROTARY SCROLL TROCHOIDAL SINGLESTAGE BOOSTER OPENTYPE HERMETIC SEMIHERMETIC WELDEDSHELLHERMETIC ROLLINGPISTON ROTARYVANE SINGLESCREW TWINSCREW',
  IfcCondenser: 'WATERCOOLEDSHELLTUBE WATERCOOLEDSHELLCOIL WATERCOOLEDTUBEINTUBE WATERCOOLEDBRAZEDPLATE AIRCOOLED EVAPORATIVECOOLED',
  IfcController: 'FLOATING PROPORTIONAL PROPORTIONALINTEGRAL PROPORTIONALINTEGRALDERIVATIVE TIMEDTWOPOSITION TWOPOSITION',
  IfcCooledBeam: 'ACTIVE PASSIVE',
  IfcCoolingTower: 'NATURALDRAFT MECHANICALINDUCEDDRAFT MECHANICALFORCEDDRAFT',
  IfcCovering: 'CEILING FLOORING CLADDING ROOFING INSULATION MEMBRANE SLEEVING WRAPPING',
  IfcCurtainWall: '',
  IfcDamper:
    'CONTROLDAMPER FIREDAMPER SMOKEDAMPER FIRESMOKEDAMPER BACKDRAFTDAMPER RELIEFDAMPER BLASTDAMPER GRAVITYDAMPER GRAVITYRELIEFDAMPER BALANCINGDAMPER FUMEHOODEXHAUST',
  IfcDistributionChamberElement: 'FORMEDDUCT INSPECTIONCHAMBER INSPECTIONPIT MANHOLE METERCHAMBER SUMP TRENCH VALVECHAMBER',
  IfcDuctFitting: 'BEND CONNECTOR ENTRY EXIT JUNCTION OBSTRUCTION TRANSITION',
  IfcDuctSegment: 'RIGIDSEGMENT FLEXIBLESEGMENT',
  IfcDuctSilencer: 'FLATOVAL RECTANGULAR ROUND',
  IfcElectricAppliance:
    'COMPUTER DIRECTWATERHEATER DISHWASHER ELECTRICCOOKER ELECTRICHEATER FACSIMILE FREESTANDINGFAN FREEZER FRIDGE_FREEZER HANDDRYER INDIRECTWATERHEATER MICROWAVE PHOTOCOPIER PRINTER REFRIGERATOR RADIANTHEATER SCANNER TELEPHONE TUMBLEDRYER TV VENDINGMACHINE WASHINGMACHINE WATERHEATER WATERCOOLER',
  IfcElectricFlowStorageDevice: 'BATTERY CAPACITORBANK HARMONICFILTER INDUCTORBANK UPS',
  IfcElectricGenerator: '',
  IfcElectricMotor: 'DC INDUCTION POLYPHASE RELUCTANCESYNCHRONOUS SYNCHRONOUS',
  IfcElectricTimeControl: 'TIMECLOCK TIMEDELAY RELAY',
  IfcElementAssembly: 'ACCESSORY_ASSEMBLY ARCH BEAM_GRID BRACED_FRAME GIRDER REINFORCEMENT_UNIT RIGID_FRAME SLAB_FIELD TRUSS',
  IfcEvaporativeCooler:
    'DIRECTEVAPORATIVERANDOMMEDIAAIRCOOLER DIRECTEVAPORATIVERIGIDMEDIAAIRCOOLER DIRECTEVAPORATIVESLINGERSPACKAGEDAIRCOOLER DIRECTEVAPORATIVEPACKAGEDROTARYAIRCOOLER DIRECTEVAPORATIVEAIRWASHER INDIRECTEVAPORATIVEPACKAGEAIRCOOLER INDIRECTEVAPORATIVEWETCOIL INDIRECTEVAPORATIVECOOLINGTOWERORCOILCOOLER INDIRECTDIRECTCOMBINATION',
  IfcEvaporator: 'DIRECTEXPANSIONSHELLANDTUBE DIRECTEXPANSIONTUBEINTUBE DIRECTEXPANSIONBRAZEDPLATE FLOODEDSHELLANDTUBE SHELLANDCOIL',
  IfcFan:
    'CENTRIFUGALFORWARDCURVED CENTRIFUGALRADIAL CENTRIFUGALBACKWARDINCLINEDCURVED CENTRIFUGALAIRFOIL TUBEAXIAL VANEAXIAL PROPELLORAXIAL',
  IfcFilter: 'AIRPARTICLEFILTER ODORFILTER OILFILTER STRAINER WATERFILTER',
  IfcFireSuppressionTerminal: 'BREECHINGINLET FIREHYDRANT HOSEREEL SPRINKLER SPRINKLERDEFLECTOR',
  IfcFlowInstrument: 'PRESSUREGAUGE THERMOMETER AMMETER FREQUENCYMETER POWERFACTORMETER PHASEANGLEMETER VOLTMETER_PEAK VOLTMETER_RMS',
  IfcFlowMeter: 'ELECTRICMETER ENERGYMETER FLOWMETER GASMETER OILMETER WATERMETER',
  IfcFooting: 'FOOTING_BEAM PAD_FOOTING PILE_CAP STRIP_FOOTING',
  IfcHeatExchanger: 'PLATE SHELLANDTUBE',
  IfcHumidifier:
    'STEAMINJECTION ADIABATICAIRWASHER ADIABATICPAN ADIABATICWETTEDELEMENT ADIABATICATOMIZING ADIABATICULTRASONIC ADIABATICRIGIDMEDIA ADIABATICCOMPRESSEDAIRNOZZLE ASSISTEDELECTRIC ASSISTEDNATURALGAS ASSISTEDPROPANE ASSISTEDBUTANE ASSISTEDSTEAM',
  IfcJunctionBox: '',
  IfcLamp: 'COMPACTFLUORESCENT FLUORESCENT HIGHPRESSUREMERCURY HIGHPRESSURESODIUM METALHALIDE TUNGSTENFILAMENT',
  IfcLightFixture: 'POINTSOURCE DIRECTIONSOURCE',
  IfcMember: 'BRACE CHORD COLLAR MEMBER MULLION PLATE POST PURLIN RAFTER STRINGER STRUT STUD',
  IfcMotorConnection: 'BELTDRIVE COUPLING DIRECTDRIVE',
  IfcOutlet: 'AUDIOVISUALOUTLET COMMUNICATIONSOUTLET POWEROUTLET',
  IfcPile: 'COHESION FRICTION SUPPORT',
  IfcPipeFitting: 'BEND CONNECTOR ENTRY EXIT JUNCTION OBSTRUCTION TRANSITION',
  IfcPipeSegment: 'FLEXIBLESEGMENT RIGIDSEGMENT GUTTER SPOOL',
  IfcPlate: 'CURTAIN_PANEL SHEET',
  IfcProtectiveDevice: 'FUSEDISCONNECTOR CIRCUITBREAKER EARTHFAILUREDEVICE RESIDUALCURRENTCIRCUITBREAKER RESIDUALCURRENTSWITCH VARISTOR',
  IfcPump: 'CIRCULATOR ENDSUCTION SPLITCASE VERTICALINLINE VERTICALTURBINE',
  IfcRailing: 'HANDRAIL GUARDRAIL BALUSTRADE',
  IfcRamp: 'STRAIGHT_RUN_RAMP TWO_STRAIGHT_RUN_RAMP QUARTER_TURN_RAMP TWO_QUARTER_TURN_RAMP HALF_TURN_RAMP SPIRAL_RAMP',
  IfcRampFlight: 'STRAIGHT SPIRAL',
  IfcRoof:
    'FLAT_ROOF SHED_ROOF GABLE_ROOF HIP_ROOF HIPPED_GABLE_ROOF GAMBREL_ROOF MANSARD_ROOF BARREL_ROOF RAINBOW_ROOF BUTTERFLY_ROOF PAVILION_ROOF DOME_ROOF FREEFORM',
  IfcSanitaryTerminal: 'BATH BIDET CISTERN SHOWER SINK SANITARYFOUNTAIN TOILETPAN URINAL WASHHANDBASIN WCSEAT',
  IfcSensor:
    'CO2SENSOR FIRESENSOR FLOWSENSOR GASSENSOR HEATSENSOR HUMIDITYSENSOR LIGHTSENSOR MOISTURESENSOR MOVEMENTSENSOR PRESSURESENSOR SMOKESENSOR SOUNDSENSOR TEMPERATURESENSOR',
  IfcSlab: 'FLOOR ROOF LANDING BASESLAB',
  IfcSpaceHeater: 'SECTIONALRADIATOR PANELRADIATOR TUBULARRADIATOR CONVECTOR BASEBOARDHEATER FINNEDTUBEUNIT UNITHEATER',
  IfcStackTerminal: 'BIRDCAGE COWL RAINWATERHOPPER',
  IfcStair:
    'STRAIGHT_RUN_STAIR TWO_STRAIGHT_RUN_STAIR QUARTER_WINDING_STAIR QUARTER_TURN_STAIR HALF_WINDING_STAIR HALF_TURN_STAIR TWO_QUARTER_WINDING_STAIR TWO_QUARTER_TURN_STAIR THREE_QUARTER_WINDING_STAIR THREE_QUARTER_TURN_STAIR SPIRAL_STAIR DOUBLE_RETURN_STAIR CURVED_RUN_STAIR TWO_CURVED_RUN_STAIR',
  IfcStairFlight: 'STRAIGHT WINDER SPIRAL CURVED FREEFORM',
  IfcSwitchingDevice: 'CONTACTOR EMERGENCYSTOP STARTER SWITCHDISCONNECTOR TOGGLESWITCH',
  IfcTank: 'PREFORMED SECTIONAL EXPANSION PRESSUREVESSEL',
  IfcTransformer: 'CURRENT FREQUENCY VOLTAGE',
  IfcTransportElement: 'ELEVATOR ESCALATOR MOVINGWALKWAY',
  IfcTubeBundle: 'FINNED',
  IfcUnitaryEquipment: 'AIRHANDLER AIRCONDITIONINGUNIT SPLITSYSTEM ROOFTOPUNIT',
  IfcValve:
    'AIRRELEASE ANTIVACUUM CHANGEOVER CHECK COMMISSIONING DIVERTING DRAWOFFCOCK DOUBLECHECK DOUBLEREGULATING FAUCET FLUSHING GASCOCK GASTAP ISOLATING MIXING PRESSUREREDUCING PRESSURERELIEF REGULATING SAFETYCUTOFF STEAMTRAP STOPCOCK',
  IfcVibrationIsolator: 'COMPRESSION SPRING',
  IfcWall: 'STANDARD POLYGONAL SHEAR ELEMENTEDWALL PLUMBINGWALL',
  IfcWasteTerminal:
    'FLOORTRAP FLOORWASTE GULLYSUMP GULLYTRAP GREASEINTERCEPTOR OILINTERCEPTOR PETROLINTERCEPTOR ROOFDRAIN WASTEDISPOSALUNIT WASTETRAP',
};

/** classes without a type class of their own, or with an abstract one */
const NO_TYPE =
  'IfcAudioVisualAppliance IfcBuildingElementPart IfcBurner IfcCableFitting IfcChimney IfcCivilElement IfcCommunicationsAppliance IfcElectricDistributionBoard IfcElementAssembly IfcEngine IfcFooting IfcGeographicElement IfcInterceptor IfcMedicalDevice IfcPile IfcProtectiveDeviceTrippingUnit IfcRamp IfcRoof IfcShadingDevice IfcSolarDevice IfcStair IfcUnitaryControlElement IfcDistributionControlElement IfcDistributionFlowElement IfcEnergyConversionDevice IfcFlowController IfcFlowFitting IfcFlowMovingDevice IfcFlowSegment IfcFlowStorageDevice IfcFlowTerminal IfcFlowTreatmentDevice'.split(
    ' ',
  );

/** The class an element is written as in IFC 2x3. */
export const exportClass2x3 = (ifcClass: string | undefined): ElementClass => {
  const { source } = exportClass(ifcClass);
  const name = WRITTEN_AS.get(source) ?? source;
  return { name, source, attributes: ATTRIBUTES[name] ?? 8, predefinedAt: PREDEFINED_AT[name] ?? -1 };
};

/** A predefined type as IFC 2x3 knows it for this class: one it lacks is user-defined. */
export const predefined2x3 = (source: string, predefined = 'NOTDEFINED') => {
  if (predefined === 'NOTDEFINED' || PREDEFINED[source]?.split(' ').includes(predefined)) {
    return predefined;
  }
  // the shape of a roof is the one that cannot be
  return source === 'IfcRoof' ? 'NOTDEFINED' : 'USERDEFINED';
};

/** The type object of an element class in IFC 2x3, see `exportType`. */
export const exportType2x3 = ({ source }: ElementClass, predefined?: string): TypeClass => {
  if (source === 'IfcDoor' || source === 'IfcWindow') {
    return { name: `${source}Style`, elementType: false, rest: ['.NOTDEFINED.', '.NOTDEFINED.', '.F.', '.F.'] };
  }
  if (NO_TYPE.includes(source)) {
    return { name: 'IfcTypeProduct', elementType: false, rest: [] };
  }
  const rest = source === 'IfcFurniture' ? ['.NOTDEFINED.'] : PREDEFINED[source] == null ? [] : [`.${predefined2x3(source, predefined)}.`];
  return { name: `${source}Type`, elementType: true, rest };
};

/** In IFC 2x3, and files read from it, the type says more than the element: an IfcFlowMovingDevice of an IfcPumpType is a pump. */
export const classOfType = (element: ElementClass, typeClass: string): ElementClass => {
  const ofType = typeClass.replace(/Type$/, '');
  const more = WRITTEN_AS.get(ofType) === element.name && element.name !== 'IfcBuildingElementProxy';
  return more ? { ...exportClass(ofType), name: element.name } : element;
};
// i18n-ignore-end
