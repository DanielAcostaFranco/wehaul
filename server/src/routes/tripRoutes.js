import express, { Router } from 'express';
import {
  acceptTripRequest, addTrip, cancelTripRequest, createVehicle, listAvailableTrips, listTrips, listVehicles, quoteTrip, rateTripRequest, removeVehicle,
  requireCustomer, requireCustomerOrDriver, requireDriver, showTrip, updateDriverLocationRequest, updateTripStatusRequest, updateVehicle, uploadPhoto, validateTripId,
} from '../controllers/tripController.js';

const router = Router();
router.param('tripId', validateTripId);

router.get('/', ...requireCustomerOrDriver, listTrips);
router.post('/quote', ...requireCustomer, quoteTrip);
router.post('/photos', ...requireCustomer, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '2mb' }), uploadPhoto);
router.get('/vehicles', ...requireDriver, listVehicles);
router.post('/vehicles', ...requireDriver, createVehicle);
router.patch('/vehicles/:vehicleId', ...requireDriver, updateVehicle);
router.delete('/vehicles/:vehicleId', ...requireDriver, removeVehicle);
router.get('/available', ...requireDriver, listAvailableTrips);
router.post('/', ...requireCustomer, addTrip);
router.get('/:tripId', ...requireCustomerOrDriver, showTrip);
router.post('/:tripId/accept', ...requireDriver, acceptTripRequest);
router.post('/:tripId/cancel', ...requireCustomerOrDriver, cancelTripRequest);
router.patch('/:tripId/status', ...requireDriver, updateTripStatusRequest);
router.patch('/:tripId/location', ...requireDriver, updateDriverLocationRequest);
router.post('/:tripId/rating', ...requireCustomer, rateTripRequest);

export default router;
