import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import asyncHandler from 'express-async-handler';

import UserModel from '../entities/user/user.model.js';
import TenantMembership from '../entities/tenantMembership/tenantMembership.model.js';

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

// check if token exists and resolve active tenant membership
const authenticate = asyncHandler(async (req, res, next) => {
  let token = req.headers.authorization;

  if (token && token.startsWith("Bearer")) {
    token = token.split(" ")[1];
    try {
      const { id, tenant } = jwt.verify(token, process.env.JWT_SECRET);
      if (!tenant) {
        const error = new Error("Tenant missing in token");
        error.status = 400;
        return next(error);
      }

      const activeTenantId = new mongoose.Types.ObjectId(tenant);

      // Run user and membership lookups in parallel as plain objects
      const [userDoc, membership] = await Promise.all([
        UserModel.findById(id, { password: 0 }).lean(),
        TenantMembership.findOne({
          user: id,
          tenant: activeTenantId,
          status: 'active',
        }).lean(),
      ]);

      if (!userDoc) {
        const error = new Error("User not found");
        error.status = 401;
        return next(error);
      }

      // Superusers have platform-wide access
      if (userDoc.role === 'super') {
        req.user = { ...userDoc, tenant: activeTenantId };
        req.tenant = activeTenantId;
      } else {
        if (!membership) {
          return res.status(403).json({ message: "Access denied: Not an active member of this company" });
        }

        req.membership = membership;
        req.tenant = activeTenantId;
        req.user = {
          ...userDoc,
          permissions: membership.permissions,
          role: membership.role,
          designation: membership.designation,
          tenant: activeTenantId,
        };
      }

      // Update lastSeen in background, throttled to once every 5 minutes
      if (
        !userDoc.lastSeen ||
        Date.now() - new Date(userDoc.lastSeen).getTime() > LAST_SEEN_THROTTLE_MS
      ) {
        setImmediate(() => {
          UserModel.updateOne({ _id: id }, { lastSeen: new Date() }).catch(
            (error) => {
              console.error("Failed to update lastSeen", error);
            },
          );
        });
      }
      next();
    } catch (err) {
      const error = new Error("Invalid Token.");
      error.status = 401;
      next(error);
    }
  } else {
    res.status(401).json({ message: "Not Authorized! Please login " });
  }
});

const admin = (req, res, next) => {
  if (req.user && req.user.isAdmin) {
    next();
  } else {
    const err = new Error("Not authorized as an admin");
    err.status = 401;
    next(err);
  }
};

function checkPermission(resource, action) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    const userPermissions = req.user.permissions;

    if (!userPermissions[resource] || !userPermissions[resource][action]) {
      return res.status(403).json({
        message: `Forbidden: you do not have permission to ${action} ${resource}`,
      });
    }

    next();
  };
}

// Superuser-only guard
const requireSuperuser = (req, res, next) => {
  if (req.user && (req.user.role === 'super' || req.user.isSuperAdmin === true)) {
    return next();
  }
  const err = new Error('Not authorized: superuser only');
  err.status = 403;
  return next(err);
};
export { admin, authenticate, checkPermission, requireSuperuser };
