import { IconAirConditioning, IconArmchair, IconBolt, IconDroplet, IconElevator, IconPaint, IconParking, IconPaw, IconSparkles, IconTool, IconTruck, IconWindow } from '@tabler/icons-react'

export const CAT_ICONS: Record<string, typeof IconTool> = { cleaning: IconSparkles, plumber: IconDroplet, electrician: IconBolt, carpenter: IconArmchair, painter: IconPaint, ac: IconAirConditioning, moving: IconTruck, handyman: IconTool }
export const CAT_TINT: Record<string, string> = { cleaning: '#E3EEF0', plumber: '#DFE9F3', electrician: '#F6ECD2', carpenter: '#EFE5DA', painter: '#F4E2DC', ac: '#DEECEE', moving: '#E8E9DD', handyman: '#E9E6E2' }
export const AMEN_ICONS: Record<string, typeof IconTool> = { terrace: IconWindow, elevator: IconElevator, parking: IconParking, ac: IconAirConditioning, pets: IconPaw }
