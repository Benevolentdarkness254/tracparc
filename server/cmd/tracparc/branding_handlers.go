package main

// HTTP adapter for per-SACCO branding (ANCHOR §17 D9). All domain logic — shape,
// validation and the retire-never-delete writes — lives in internal/branding;
// this file only parses HTTP, calls the model inside a tenant-scoped transaction,
// and maps errors to status codes.
//
//   GET  /v1/config/branding        — active branding (any authenticated role)
//   PUT  /v1/config/branding        — set/replace branding (tech_admin / ops manager)
//   POST /v1/config/branding/retire — retire branding → default theme (admins)

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"

	"tracparc/server/internal/branding"
	"tracparc/server/internal/db"
)

func getBranding(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		var b branding.Branding
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			var e error
			b, e = branding.GetActive(c.Request.Context(), tx, id.SACCOID)
			return e
		})
		if err != nil {
			// No active branding is the normal case → default theme, not an error.
			if errors.Is(err, branding.ErrNotFound) {
				c.JSON(http.StatusOK, branding.Branding{})
				return
			}
			respondErr(c, err, "branding read failed")
			return
		}
		c.JSON(http.StatusOK, b)
	}
}

func putBranding(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !configRole(c) {
			c.JSON(http.StatusForbidden, gin.H{"error": "branding edit requires tech_admin or parcel_ops_manager"})
			return
		}
		var req branding.Branding
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if err := req.Validate(); err != nil {
			var ve *branding.ValidationError
			if errors.As(err, &ve) {
				c.JSON(http.StatusBadRequest, gin.H{"error": ve.Msg})
				return
			}
			respondErr(c, err, "branding validation failed")
			return
		}
		id := identityOf(c)
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			return branding.Replace(c.Request.Context(), tx, id.SACCOID, id.UserID, req)
		})
		if err != nil {
			var ve *branding.ValidationError
			if errors.As(err, &ve) {
				c.JSON(http.StatusBadRequest, gin.H{"error": ve.Msg})
				return
			}
			respondErr(c, err, "branding save failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"saved": true})
	}
}

func retireBranding(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !configRole(c) {
			c.JSON(http.StatusForbidden, gin.H{"error": "branding retire requires tech_admin or parcel_ops_manager"})
			return
		}
		id := identityOf(c)
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			return branding.RetireActive(c.Request.Context(), tx, id.SACCOID)
		})
		if err != nil {
			respondErr(c, err, "branding retire failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"retired": true})
	}
}
