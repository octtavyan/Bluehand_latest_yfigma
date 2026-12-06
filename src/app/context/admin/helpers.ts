import type { CanvasSize, FrameType, OrderItem } from '../adminTypes';

export const generateSlug = (text: string): string => {
  return text
    .toLowerCase()
    .trim()
    // Replace Romanian characters
    .replace(/ă/g, 'a')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/ș/g, 's')
    .replace(/ț/g, 't')
    // Remove special characters except spaces and hyphens
    .replace(/[^\w\s-]/g, '')
    // Replace spaces with hyphens
    .replace(/\s+/g, '-')
    // Replace multiple hyphens with single hyphen
    .replace(/-+/g, '-')
    // Remove leading/trailing hyphens
    .replace(/^-+|-+$/g, '');
};

export const findSizeById = (sizes: CanvasSize[], sizeId: string) => sizes.find(size => size.id === sizeId);

export const findSizeByDimensions = (sizes: CanvasSize[], width: number, height: number) =>
  sizes.find(size => size.width === width && size.height === height);

export const getSizesByIds = (sizes: CanvasSize[], sizeIds: string[]): CanvasSize[] =>
  sizeIds.map(id => findSizeById(sizes, id)).filter((s): s is CanvasSize => s !== undefined);

export const getDiscountForSize = (sizes: CanvasSize[], sizeId: string): number => {
  const size = sizes.find(s => s.id === sizeId);
  return size?.discount || 0;
};

export const getFrameTypeById = (frameTypes: FrameType[], frameTypeId: string) =>
  frameTypes.find(frameType => frameType.id === frameTypeId);

export const getFrameTypesByIds = (frameTypes: FrameType[], frameTypeIds: string[]): FrameType[] =>
  frameTypeIds.map(id => getFrameTypeById(frameTypes, id)).filter((f): f is FrameType => f !== undefined);

export const getFramePriceForSize = (sizes: CanvasSize[], sizeId: string, frameTypeId: string): {
  price: number;
  discount: number;
  availableForCanvas?: boolean;
  availableForPrint?: boolean;
} => {
  const size = sizes.find(s => s.id === sizeId);
  if (!size || !size.framePrices || !size.framePrices[frameTypeId]) {
    return { price: 0, discount: 0, availableForCanvas: true, availableForPrint: true };
  }
  return size.framePrices[frameTypeId];
};

export const countUnreadNotes = (orders: OrderItem[], orderId: string) => {
  const order = orders.find(o => o.id === orderId);
  if (!order?.orderNotes) return 0;
  return order.orderNotes.filter(note => note.status === 'open' && !note.isRead).length;
};

export const countTotalNotes = (orders: OrderItem[], orderId: string) => {
  const order = orders.find(o => o.id === orderId);
  if (!order?.orderNotes) return 0;
  return order.orderNotes.length;
};
