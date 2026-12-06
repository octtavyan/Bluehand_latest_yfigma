// Stub for FAN Courier integration. The real service was removed during cleanup;
// this keeps dynamic imports in AdminContext resolvable until the integration returns.

type AddressParsed = {
  street: string;
  city: string;
  county: string;
  postalCode: string;
};

type Dimensions = { length: number; width: number; height: number };

type ShipmentInfo = Record<string, unknown>;

const NOT_CONFIGURED_ERROR = 'FAN Courier credentials not configured';

export const fanCourierService = {
  parseAddress(
    address?: string,
    city?: string,
    county?: string,
    postalCode?: string,
  ): AddressParsed {
    return {
      street: address ?? '',
      city: city ?? '',
      county: county ?? '',
      postalCode: postalCode ?? '',
    };
  },

  calculateDimensions(_items: unknown[] = []): Dimensions {
    return { length: 30, width: 30, height: 5 };
  },

  calculateWeight(items: unknown[] = []): number {
    return Math.max(1, items.length);
  },

  async generateAWB(
    _info: ShipmentInfo,
  ): Promise<{ success: boolean; awb?: string; error?: string }> {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  },

  async trackAWB(
    _awb: string,
  ): Promise<{ success: false; status?: string; error: string }> {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  },

  async getAWBLabel(
    _awb: string,
    _format: 'pdf' | 'html' = 'pdf',
  ): Promise<Blob | null> {
    return null;
  },
};

export default fanCourierService;
