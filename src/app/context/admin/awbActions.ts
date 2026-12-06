import type React from 'react';
import { supabase } from '../../lib/supabase';
import { toast } from 'sonner';
import type { OrderItem } from '../adminTypes';

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

export const createAwbActions = ({ orders, setOrders, addOrderNote }: {
  orders: OrderItem[];
  setOrders: SetState<OrderItem[]>;
  addOrderNote: (orderId: string, text: string) => Promise<void>;
}) => {
  const generateAWB = async (orderId: string): Promise<{ success: boolean; awb?: string; error?: string }> => {
    try {
      const order = orders.find(o => o.id === orderId);
      if (!order) {
        return { success: false, error: 'Order not found' };
      }

      // Dynamic import to avoid loading if not needed
      const { fanCourierService } = await import('../../services/fanCourierService');

      // Parse address
      const addressParsed = fanCourierService.parseAddress(
        order.address,
        order.city,
        order.county,
        order.postalCode
      );

      // Calculate dimensions and weight
      const dimensions = order.packageDimensions || fanCourierService.calculateDimensions(order.canvasItems);
      const weight = order.packageWeight || fanCourierService.calculateWeight(order.canvasItems);

      // Prepare shipment info
      const shipmentInfo = {
        service: order.deliveryMethod === 'express' ? 'Express' as const : 'Standard' as const,
        packages: {
          parcel: 1,
          envelopes: 0,
        },
        weight,
        cod: order.paymentMethod === 'cash' ? order.totalPrice : 0,
        declaredValue: order.totalPrice,
        payment: 'sender' as const,
        observation: order.notes || 'Canvas BlueHand',
        content: `Canvas personalizat - ${order.canvasItems.length} buc`,
        dimensions,
        options: ['X'], // Standard options
        recipient: {
          name: order.clientName,
          phone: order.clientPhone,
          email: order.clientEmail,
          address: addressParsed,
        },
      };

      // Generate AWB
      const result = await fanCourierService.generateAWB(shipmentInfo);

      if (result.success && result.awb) {
        // Update order with AWB data
        const awbData = {
          awbNumber: result.awb,
          awbGeneratedAt: new Date().toISOString(),
          awbStatus: 'pending' as const,
          awbTrackingUrl: `https://www.fancourier.ro/awb-tracking/?tracking=${result.awb}`,
          packageWeight: weight,
          packageDimensions: dimensions,
        };

        // Update in database
        await supabase
          .from('orders')
          .update({
            awb_number: awbData.awbNumber,
            awb_generated_at: awbData.awbGeneratedAt,
            awb_status: awbData.awbStatus,
            awb_tracking_url: awbData.awbTrackingUrl,
            package_weight: awbData.packageWeight,
            package_dimensions: JSON.stringify(awbData.packageDimensions),
          })
          .eq('id', orderId);

        // Update local state
        setOrders(prev => prev.map(o => 
          o.id === orderId ? { ...o, ...awbData } : o
        ));

        // Add a note
        await addOrderNote(orderId, `AWB generat: ${result.awb}`);

        toast.success(`AWB ${result.awb} generat cu succes!`);
        return { success: true, awb: result.awb };
      }

      return result;
    } catch (error: any) {
      console.error('Error generating AWB:', error);
      
      // Show more helpful error messages
      if (error.message?.includes('credentials not configured') || error.message?.includes('Client ID not configured')) {
        toast.error(
          'FAN Courier nu este configurat. Mergi la Setări → FAN Courier AWB pentru a configura.',
          { duration: 6000 }
        );
        return { success: false, error: 'FAN Courier not configured. Please go to Settings → FAN Courier AWB to configure.' };
      }
      
      toast.error(`Eroare la generarea AWB: ${error.message || 'Eroare necunoscută'}`, { duration: 5000 });
      return { success: false, error: error.message || 'Unknown error' };
    }
  };

  const updateAWBTracking = async (orderId: string): Promise<void> => {
    try {
      const order = orders.find(o => o.id === orderId);
      if (!order || !order.awbNumber) {
        toast.error('AWB nu a fost generat încă');
        return;
      }

      const { fanCourierService } = await import('../../services/fanCourierService');
      const trackingResult = await fanCourierService.trackAWB(order.awbNumber);

      if (trackingResult.success && trackingResult.status) {
        // Map FAN Courier status to our status
        let awbStatus: 'pending' | 'in_transit' | 'delivered' | 'returned' | 'cancelled' = 'pending';
        
        const statusLower = trackingResult.status.toLowerCase();
        if (statusLower.includes('livrat') || statusLower.includes('delivered')) {
          awbStatus = 'delivered';
        } else if (statusLower.includes('retur') || statusLower.includes('return')) {
          awbStatus = 'returned';
        } else if (statusLower.includes('anulat') || statusLower.includes('cancel')) {
          awbStatus = 'cancelled';
        } else if (statusLower.includes('transit') || statusLower.includes('curs')) {
          awbStatus = 'in_transit';
        }

        const updateData = {
          awbStatus,
          awbLastUpdate: new Date().toISOString(),
        };

        // Update in database
        await supabase
          .from('orders')
          .update({
            awb_status: updateData.awbStatus,
            awb_last_update: updateData.awbLastUpdate,
          })
          .eq('id', orderId);

        // Update local state
        setOrders(prev => prev.map(o => 
          o.id === orderId ? { ...o, ...updateData } : o
        ));

        toast.success(`Status AWB actualizat: ${trackingResult.status}`);
      } else {
        toast.error(trackingResult.error || 'Nu s-a putut actualiza tracking-ul');
      }
    } catch (error) {
      console.error('Error updating AWB tracking:', error);
      toast.error('Eroare la actualizarea tracking-ului');
    }
  };

  const downloadAWBLabel = async (orderId: string): Promise<void> => {
    try {
      const order = orders.find(o => o.id === orderId);
      if (!order || !order.awbNumber) {
        toast.error('AWB nu a fost generat încă');
        return;
      }

      const { fanCourierService } = await import('../../services/fanCourierService');
      const labelBlob = await fanCourierService.getAWBLabel(order.awbNumber, 'pdf');

      if (labelBlob) {
        // Create download link
        const url = window.URL.createObjectURL(labelBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `AWB_${order.awbNumber}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);

        toast.success('Etichetă AWB descărcată');
      } else {
        toast.error('Nu s-a putut descărca eticheta AWB');
      }
    } catch (error) {
      console.error('Error downloading AWB label:', error);
      toast.error('Eroare la descărcarea etichetei');
    }
  };

  return { generateAWB, updateAWBTracking, downloadAWBLabel };
};
