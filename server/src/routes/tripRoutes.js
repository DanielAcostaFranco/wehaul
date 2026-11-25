import { Router } from 'express';
import {
  acceptTripRequest, addTrip, cancelTripRequest, createVehicle, listAvailableTrips, listTrips, listVehicles, quoteTrip, rateTripRequest,
  requireCustomer, requireCustomerOrDriver, requireDriver, showTrip, updateDriverLocationRequest, updateTripStatusRequest, updateVehicle, validateTripId,
} from '../controllers/tripController.js';

const router = Router();
router.param('tripId', validateTripId);

router.get('/', ...requireCustomerOrDriver, listTrips);
router.post('/quote', ...requireCustomer, quoteTrip);
router.get('/vehicles', ...requireDriver, listVehicles);
router.post('/vehicles', ...requireDriver, createVehicle);
router.patch('/vehicles/:vehicleId', ...requireDriver, updateVehicle);
router.get('/available', ...requireDriver, listAvailableTrips);
router.post('/', ...requireCustomer, addTrip);
router.get('/:tripId', ...requireCustomerOrDriver, showTrip);
router.post('/:tripId/accept', ...requireDriver, acceptTripRequest);
router.post('/:tripId/cancel', ...requireCustomerOrDriver, cancelTripRequest);
router.patch('/:tripId/status', ...requireDriver, updateTripStatusRequest);
router.patch('/:tripId/location', ...requireDriver, updateDriverLocationRequest);
router.post('/:tripId/rating', ...requireCustomer, rateTripRequest);

export default router;
