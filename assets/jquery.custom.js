/*
 * Custom JS for Pattupavadai theme
 * Includes Gift Wrap per-product selector, sync, and checkout validation (Mini Cart + Cart Page).
 */
(function () {
  if (window.__ppGiftWrapInitialized) return;
  window.__ppGiftWrapInitialized = true;

  var skipNextCartSubmit = false;
  var isRefreshingCartSection = false;
  var pendingCartSectionRefresh = null;

  function rootUrl() {
    if (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) {
      return window.Shopify.routes.root;
    }
    return '/';
  }

  function formatPlural(count, singular, plural) {
    return count === 1 ? singular : plural;
  }

  function parseCartJsonFromDom() {
    var minicartScript = document.querySelector('#js_cart_popup #json-data-cart');
    var pageScript = document.querySelector('.data-json-cart');
    var raw = (minicartScript && minicartScript.textContent) || (pageScript && pageScript.textContent) || '';
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function getWidgetState($w) {
    return {
      context: $w.attr('data-context') || 'cart',
      giftHandle: $w.attr('data-gift-handle') || '',
      giftProductId: parseInt($w.attr('data-gift-product-id'), 10) || 0,
      giftVariantId: parseInt($w.attr('data-gift-variant-id'), 10) || 0,
      giftQty: parseInt($w.attr('data-gift-qty'), 10) || 0,
      giftLine: parseInt($w.attr('data-gift-line'), 10) || 0,
      giftKey: $w.attr('data-gift-key') || '',
      dressCount: parseInt($w.attr('data-dress-count'), 10) || 0,
      requiredChecks: parseInt($w.attr('data-required-checks'), 10) || 0,
      savedIds: $w.attr('data-saved-ids') || '',
      serverValid: $w.attr('data-valid') === 'true'
    };
  }

  function getCheckedInfo($w) {
    var keys = [];
    var labels = [];
    $w.find('.pp-giftwrap-checkbox:checked').each(function () {
      var $cb = jQuery(this);
      keys.push($cb.val());
      labels.push($cb.attr('data-label') || '');
    });
    return {
      keys: keys,
      labels: labels,
      count: keys.length
    };
  }

  function setFeedback($w, message, type) {
    var $fb = $w.find('.pp-giftwrap-feedback');
    $fb.removeClass('is-error is-success');
    if (!message) {
      $fb.text('');
      return;
    }
    if (type === 'error') $fb.addClass('is-error');
    if (type === 'success') $fb.addClass('is-success');
    $fb.text(message);
  }

  function resetCheckboxesToSaved($w) {
    var state = getWidgetState($w);
    var savedTokens = state.savedIds ? state.savedIds.split(',') : [];
    $w.find('.pp-giftwrap-checkbox').each(function () {
      var $cb = jQuery(this);
      var key = $cb.val();
      var vid = $cb.attr('data-variant-id');
      var isSaved = savedTokens.indexOf(key) !== -1 || (vid && savedTokens.indexOf(vid) !== -1);
      $cb.prop('checked', isSaved);
    });
    refreshWidgetUI($w);
    if (state.giftQty > 0 && !state.serverValid) {
      setFeedback($w, getInvalidMessage(state, getCheckedInfo($w).count), 'error');
    } else {
      setFeedback($w, '', '');
    }
  }

  function refreshWidgetUI($w) {
    var state = getWidgetState($w);
    var checked = getCheckedInfo($w);

    $w.find('.pp-giftwrap-option').each(function () {
      var $opt = jQuery(this);
      var isChecked = $opt.find('.pp-giftwrap-checkbox').is(':checked');
      $opt.toggleClass('is-checked', isChecked);
      $opt.toggleClass(
        'is-disabled-limit',
        state.giftQty > 0 && state.requiredChecks > 0 && !isChecked && checked.count >= state.requiredChecks
      );
    });

    var $badge = $w.find('.pp-giftwrap-count-badge');
    var $applyText = $w.find('.pp-giftwrap-apply-text');

    if (state.giftQty > 0) {
      if ($badge.length) {
        $badge.text(checked.count + '/' + state.requiredChecks);
      }
      if ($applyText.length) {
        $applyText.text('Save Gift Wrap (' + checked.count + '/' + state.requiredChecks + ')');
      }
    } else if ($applyText.length) {
      if (checked.count === 0) {
        $applyText.text('Add A Gift Wrap');
      } else {
        $applyText.text(
          'Add Gift Wrap (' + checked.count + ' ' + formatPlural(checked.count, 'product', 'products') + ')'
        );
      }
    }
  }

  function getInvalidMessage(state, currentCheckedCount) {
    if (state.dressCount === 0) {
      return 'Please add a product to your cart or remove Gift Wrap to proceed.';
    }
    var countText = typeof currentCheckedCount === 'number'
      ? ' (' + currentCheckedCount + '/' + state.requiredChecks + ' selected)'
      : '';
    return (
      'Please select ' +
      state.requiredChecks +
      ' ' +
      formatPlural(state.requiredChecks, 'product', 'products') +
      ' for your ' +
      state.giftQty +
      ' ' +
      formatPlural(state.giftQty, 'Gift Wrap', 'Gift Wraps') +
      countText +
      ' to proceed.'
    );
  }

  function syncCheckoutGuards() {
    var $ = jQuery;
    var $minicartWidget = $('#js_cart_popup [data-pp-giftwrap-widget]');
    var $cartWidget = $('.shoppingcart-content [data-pp-giftwrap-widget]');
    var $activeWidget = $cartWidget.length ? $cartWidget : $minicartWidget;

    var invalid = false;
    if ($activeWidget.length) {
      var state = getWidgetState($activeWidget);
      if (state.giftQty > 0 && !state.serverValid) {
        invalid = true;
      }
    }

    $('#js_cart_popup .mini_cart_addon_btn.gift').toggleClass('has-gift-error', invalid);
    $('#js_cart_popup .cms-btn-check').toggleClass('pp-checkout-blocked', invalid);

    if ($cartWidget.length) {
      var cartState = getWidgetState($cartWidget);
      var cartInvalid = cartState.giftQty > 0 && !cartState.serverValid;
      $('form.cart .btn_checkout').toggleClass('pp-checkout-blocked', cartInvalid);
      $('form.cart .additional-checkout-buttons').prop('hidden', cartInvalid);
      var $errBox = $('[data-pp-cart-checkout-error]');
      if ($errBox.length) {
        if (cartInvalid) {
          var checked = getCheckedInfo($cartWidget);
          $errBox.text(getInvalidMessage(cartState, checked.count)).removeAttr('hidden');
        } else {
          $errBox.text('').attr('hidden', 'hidden');
        }
      }
    }
  }

  function updateMinicartFromSections(sections) {
    if (!sections || !sections.minicart) return;
    document.dispatchEvent(new CustomEvent('drawer:Minicart', {
      detail: { response: { sections: sections } }
    }));
  }

  function swapNodeIfPresent(srcRoot, dstRoot, selector) {
    var srcEl = srcRoot.querySelector(selector);
    var dstEl = dstRoot.querySelector(selector);
    if (srcEl && dstEl) {
      dstEl.innerHTML = srcEl.innerHTML;
      return true;
    }
    return false;
  }

  function syncDiscountBlock(srcRoot, dstRoot) {
    var srcDiscount = srcRoot.querySelector('.cart-total .info-discount');
    var dstDiscount = dstRoot.querySelector('.cart-total .info-discount');
    if (srcDiscount && dstDiscount) {
      dstDiscount.replaceWith(srcDiscount.cloneNode(true));
    } else if (!srcDiscount && dstDiscount) {
      dstDiscount.remove();
    } else if (srcDiscount && !dstDiscount) {
      var dstTotal = dstRoot.querySelector('.cart-total .info-total');
      if (dstTotal && dstTotal.parentNode) {
        dstTotal.parentNode.insertBefore(srcDiscount.cloneNode(true), dstTotal);
      }
    }
  }

  function fetchCartSectionHtml() {
    var $ = jQuery;
    var mainSection = $('.shoppingcart-content').closest('[id^="shopify-section"]');
    if (!mainSection.length) return Promise.resolve();
    if (pendingCartSectionRefresh) return pendingCartSectionRefresh;

    var sectionId = mainSection.attr('id').replace('shopify-section-', '');
    isRefreshingCartSection = true;

    pendingCartSectionRefresh = fetch(rootUrl() + 'cart?section_id=' + encodeURIComponent(sectionId))
      .then(function (r) { return r.text(); })
      .then(function (htmlText) {
        var doc = new DOMParser().parseFromString(htmlText, 'text/html');
        var src = doc.getElementById('shopify-section-' + sectionId);
        var dst = document.getElementById('shopify-section-' + sectionId);
        if (!src || !dst) return;

        var srcTable = src.querySelector('.shopping-cart-content');
        var dstTable = dst.querySelector('.shopping-cart-content');

        if (!srcTable || !dstTable) {
          dst.innerHTML = src.innerHTML;
        } else {
          swapNodeIfPresent(src, dst, '.data-json-cart');
          swapNodeIfPresent(src, dst, '.shoppingcart-content .cart-content');
          swapNodeIfPresent(src, dst, '.shoppingcart-content .add_gift');
          swapNodeIfPresent(src, dst, '.cart-total .info-subtotal');
          swapNodeIfPresent(src, dst, '.cart-total .info-total');
          swapNodeIfPresent(src, dst, '.cart-total .total-discount');
          var srcTotalDisc = src.querySelector('.cart-total .total-discount');
          var dstTotalDisc = dst.querySelector('.cart-total .total-discount');
          if (srcTotalDisc && dstTotalDisc) {
            dstTotalDisc.setAttribute('data-total-save', srcTotalDisc.getAttribute('data-total-save') || '0');
          }
          syncDiscountBlock(src, dst);
        }

        var $newWidget = $('.shoppingcart-content [data-pp-giftwrap-widget]');
        if ($newWidget.length) {
          refreshWidgetUI($newWidget);
        }
        syncCheckoutGuards();
      })
      .catch(function (err) {
        console.log(err);
      })
      .finally(function () {
        isRefreshingCartSection = false;
        pendingCartSectionRefresh = null;
      });

    return pendingCartSectionRefresh;
  }

  function collectGiftLineKeys(cartData, state) {
    var keys = [];
    if (!cartData || !Array.isArray(cartData.items)) {
      if (state.giftKey) keys.push(state.giftKey);
      return keys;
    }
    for (var i = 0; i < cartData.items.length; i++) {
      var item = cartData.items[i];
      if (
        (state.giftHandle && item.handle === state.giftHandle) ||
        (state.giftProductId && item.product_id === state.giftProductId) ||
        (state.giftVariantId && item.variant_id === state.giftVariantId)
      ) {
        keys.push(item.key);
      }
    }
    return keys;
  }

  function consolidateExtraGiftLines(cartData, state, keepKey) {
    var keys = collectGiftLineKeys(cartData, state);
    var updates = {};
    var hasExtras = false;
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] !== keepKey) {
        updates[keys[i]] = 0;
        hasExtras = true;
      }
    }
    if (!hasExtras) return Promise.resolve(null);
    return fetch(rootUrl() + 'cart/update.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ updates: updates, sections: ['minicart'] })
    }).then(function (r) { return r.json(); });
  }

  function saveGiftWrapSelection($w, checked) {
    var state = getWidgetState($w);
    var props = {
      'Gift wrap for': checked.labels.join(' | '),
      '_gift_wrap_ids': checked.keys.join(',')
    };

    if (state.giftQty === 0) {
      return fetch(rootUrl() + 'cart/add.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
          items: [{
            id: state.giftVariantId,
            quantity: checked.count,
            properties: props
          }],
          sections: ['minicart']
        })
      }).then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok || data.status) {
            throw new Error(data.description || 'Unable to add Gift Wrap. Please try again.');
          }
          return data;
        });
      });
    }

    var cartData = parseCartJsonFromDom();
    var targetKey = state.giftKey;
    var giftKeys = collectGiftLineKeys(cartData, state);
    if (!targetKey && giftKeys.length) targetKey = giftKeys[0];

    var changePayload = {
      id: targetKey || String(state.giftLine),
      quantity: state.giftQty,
      properties: props,
      sections: ['minicart']
    };

    return fetch(rootUrl() + 'cart/change.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(changePayload)
    })
      .then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok || data.status) {
            throw new Error(data.description || 'Unable to update Gift Wrap. Please try again.');
          }
          return data;
        });
      })
      .then(function (data) {
        var keepKey = collectGiftLineKeys(data, state)[0] || targetKey;
        return consolidateExtraGiftLines(data, state, keepKey)
          .then(function (extraResp) {
            return extraResp || data;
          });
      });
  }

  function removeAllGiftWraps($w) {
    var state = getWidgetState($w);
    var cartData = parseCartJsonFromDom();
    var keys = collectGiftLineKeys(cartData, state);
    var updates = {};
    if (keys.length) {
      for (var i = 0; i < keys.length; i++) updates[keys[i]] = 0;
    } else if (state.giftVariantId) {
      updates[state.giftVariantId] = 0;
    }

    return fetch(rootUrl() + 'cart/update.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ updates: updates, sections: ['minicart'] })
    }).then(function (r) { return r.json(); });
  }

  function openMiniCartGiftPanel($wToFocus) {
    var $ = jQuery;
    var $popup = $('#js_cart_popup');
    if (!$popup.length) return;
    $popup.addClass('addons-open');
    $popup.find('#addon_gift').addClass('open').siblings('.alo_addon').removeClass('open');
    var $widget = $wToFocus || $popup.find('[data-pp-giftwrap-widget]');
    if ($widget.length) {
      refreshWidgetUI($widget);
      var state = getWidgetState($widget);
      var checked = getCheckedInfo($widget);
      if (state.giftQty > 0) {
        setFeedback($widget, getInvalidMessage(state, checked.count), 'error');
      }
    }
  }

  function closeMiniCartGiftPanel() {
    var $ = jQuery;
    $('#js_cart_popup').removeClass('addons-open').find('.alo_addon').removeClass('open');
  }

  function bindEvents() {
    var $ = jQuery;

    // Checkbox change: live counters & strict limit when giftQty > 0
    $(document).on('change', '[data-pp-giftwrap-widget] .pp-giftwrap-checkbox', function () {
      var $cb = $(this);
      var $w = $cb.closest('[data-pp-giftwrap-widget]');
      var state = getWidgetState($w);
      var checked = getCheckedInfo($w);

      if (state.giftQty > 0 && $cb.is(':checked') && checked.count > state.requiredChecks) {
        $cb.prop('checked', false);
        refreshWidgetUI($w);
        setFeedback(
          $w,
          'You have ' + state.giftQty + ' ' + formatPlural(state.giftQty, 'Gift Wrap', 'Gift Wraps') +
            ' in your cart. Please deselect an item first or update the Gift Wrap quantity.',
          'error'
        );
        return;
      }

      refreshWidgetUI($w);

      if (state.giftQty > 0) {
        if (checked.count === state.requiredChecks) {
          setFeedback(
            $w,
            checked.count + '/' + state.requiredChecks + ' selected. Click Save Gift Wrap or proceed to Checkout to confirm.',
            'success'
          );
        } else {
          setFeedback($w, getInvalidMessage(state, checked.count), 'error');
        }
      } else if (checked.count > 0) {
        setFeedback($w, '', '');
      }
    });

    // Apply / Add Gift Wrap button
    $(document).on('click', '[data-pp-giftwrap-widget] .pp-giftwrap-apply', function (e) {
      e.preventDefault();
      var $btn = $(this);
      if ($btn.hasClass('ajax_loading')) return;

      var $w = $btn.closest('[data-pp-giftwrap-widget]');
      var state = getWidgetState($w);
      var checked = getCheckedInfo($w);

      if (state.giftQty === 0 && checked.count === 0) {
        setFeedback($w, 'Please select at least 1 product to add Gift Wrap.', 'error');
        return;
      }
      if (state.giftQty > 0 && checked.count !== state.requiredChecks) {
        setFeedback($w, getInvalidMessage(state, checked.count), 'error');
        return;
      }

      $btn.addClass('ajax_loading').prop('disabled', true);
      saveGiftWrapSelection($w, checked)
        .then(function (data) {
          if (state.context === 'minicart') {
            closeMiniCartGiftPanel();
          }
          if (data && data.sections) {
            updateMinicartFromSections(data.sections);
          } else {
            $('body').trigger('update:miniCart');
          }
          return fetchCartSectionHtml();
        })
        .catch(function (err) {
          setFeedback($w, (err && err.message) || 'Unable to save Gift Wrap. Please try again.', 'error');
        })
        .finally(function () {
          $btn.removeClass('ajax_loading').prop('disabled', false);
        });
    });

    // Remove Gift Wrap button (Mini Cart + Cart Page)
    $(document).on('click', '[data-pp-giftwrap-widget] .pp-giftwrap-remove', function (e) {
      e.preventDefault();
      var $btn = $(this);
      if ($btn.prop('disabled')) return;
      var $w = $btn.closest('[data-pp-giftwrap-widget]');
      var state = getWidgetState($w);

      $btn.prop('disabled', true);
      removeAllGiftWraps($w)
        .then(function (data) {
          if (state.context === 'minicart') {
            closeMiniCartGiftPanel();
          }
          if (data && data.sections) {
            updateMinicartFromSections(data.sections);
          } else {
            $('body').trigger('update:miniCart');
          }
          return fetchCartSectionHtml();
        })
        .catch(function (err) {
          setFeedback($w, (err && err.message) || 'Unable to remove Gift Wrap. Please try again.', 'error');
        })
        .finally(function () {
          $btn.prop('disabled', false);
        });
    });

    // Mini Cart Cancel: restore unsaved checkbox changes
    $(document).on('click', '#addon_gift .btn-cancel', function () {
      var $w = $('#addon_gift [data-pp-giftwrap-widget]');
      if ($w.length) {
        resetCheckboxesToSaved($w);
      }
    });

    // Cart Page: toggle checkbox panel open/close
    $(document).on('click', '.pp-giftwrap-widget--cart .pp-giftwrap-open-btn', function (e) {
      e.preventDefault();
      var $w = $(this).closest('[data-pp-giftwrap-widget]');
      var $panel = $w.find('.pp-giftwrap-panel');
      var state = getWidgetState($w);
      var willOpen = !$panel.hasClass('is-open');

      if (willOpen) {
        $panel.removeAttr('hidden').addClass('is-open');
        if (state.giftQty > 0) $(this).text('Hide Products');
        refreshWidgetUI($w);
      } else if (state.giftQty === 0 || state.serverValid) {
        resetCheckboxesToSaved($w);
        $panel.removeClass('is-open').attr('hidden', 'hidden');
        if (state.giftQty > 0) $(this).text('Change Products');
      }
    });

    $(document).on('click', '.pp-giftwrap-widget--cart .pp-giftwrap-close-btn', function (e) {
      e.preventDefault();
      var $w = $(this).closest('[data-pp-giftwrap-widget]');
      var state = getWidgetState($w);
      resetCheckboxesToSaved($w);
      $w.find('.pp-giftwrap-panel').removeClass('is-open').attr('hidden', 'hidden');
      if (state.giftQty > 0) {
        $w.find('.pp-giftwrap-open-btn').text('Change Products');
      }
    });

    // Mini Cart alert banner -> open Gift panel
    $(document).on('click', '[data-pp-open-gift-addon]', function (e) {
      e.preventDefault();
      openMiniCartGiftPanel();
    });

    // When user opens Gift addon via Gift icon, ensure fresh UI counters
    $(document).on('click', '#js_cart_popup .mini_cart_addon_btn[data-open="gift"]', function () {
      var $w = $('#js_cart_popup [data-pp-giftwrap-widget]');
      if ($w.length) {
        refreshWidgetUI($w);
      }
    });

    // Mini Cart CHECK OUT validation
    $(document).on('click', '#js_cart_popup .cms-btn-check', function (e) {
      var $checkoutLink = $(this);
      var $w = $('#js_cart_popup [data-pp-giftwrap-widget]');
      if (!$w.length) return;

      var state = getWidgetState($w);
      if (state.giftQty === 0 || state.serverValid) return;

      e.preventDefault();
      e.stopImmediatePropagation();

      var checked = getCheckedInfo($w);
      if (state.dressCount > 0 && checked.count === state.requiredChecks) {
        var href = $checkoutLink.attr('href') || (rootUrl() + 'checkout');
        $checkoutLink.addClass('ajax_loading');
        saveGiftWrapSelection($w, checked)
          .then(function () {
            window.location.href = href;
          })
          .catch(function (err) {
            $checkoutLink.removeClass('ajax_loading');
            openMiniCartGiftPanel($w);
            setFeedback($w, (err && err.message) || getInvalidMessage(state, checked.count), 'error');
          });
        return;
      }

      openMiniCartGiftPanel($w);
    });

    // Cart Page CHECK OUT validation (button click + form submit)
    $(document).on('click', 'form.cart .btn_checkout', function (e) {
      if (skipNextCartSubmit) return;
      var $w = $('.shoppingcart-content [data-pp-giftwrap-widget]');
      if (!$w.length) return;

      var state = getWidgetState($w);
      if (state.giftQty === 0 || state.serverValid) return;

      e.preventDefault();
      e.stopImmediatePropagation();

      var $btn = $(this);
      var checked = getCheckedInfo($w);

      if (state.dressCount > 0 && checked.count === state.requiredChecks) {
        $btn.prop('disabled', true);
        saveGiftWrapSelection($w, checked)
          .then(function () {
            skipNextCartSubmit = true;
            $btn.prop('disabled', false);
            var btnEl = $btn.get(0);
            if (btnEl) {
              btnEl.click();
            } else {
              $('form.cart').trigger('submit');
            }
            setTimeout(function () {
              skipNextCartSubmit = false;
            }, 1000);
          })
          .catch(function (err) {
            $btn.prop('disabled', false);
            $w.find('.pp-giftwrap-panel').removeAttr('hidden').addClass('is-open');
            setFeedback($w, (err && err.message) || getInvalidMessage(state, checked.count), 'error');
            syncCheckoutGuards();
          });
        return;
      }

      $w.find('.pp-giftwrap-panel').removeAttr('hidden').addClass('is-open');
      setFeedback($w, getInvalidMessage(state, checked.count), 'error');
      syncCheckoutGuards();
      if ($w[0] && $w[0].scrollIntoView) {
        $w[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    $(document).on('submit', 'form.cart', function (e) {
      if (skipNextCartSubmit) {
        skipNextCartSubmit = false;
        return;
      }
      var $w = $('.shoppingcart-content [data-pp-giftwrap-widget]');
      if (!$w.length) return;
      var state = getWidgetState($w);
      if (state.giftQty > 0 && !state.serverValid) {
        e.preventDefault();
        $w.find('.pp-giftwrap-panel').removeAttr('hidden').addClass('is-open');
        var checked = getCheckedInfo($w);
        setFeedback($w, getInvalidMessage(state, checked.count), 'error');
        syncCheckoutGuards();
      }
    });

    // Keep Cart Page & Mini Cart synchronized whenever cart changes via theme AJAX
    document.addEventListener('drawer:Minicart', function () {
      setTimeout(function () {
        var $minicartWidget = $('#js_cart_popup [data-pp-giftwrap-widget]');
        if ($minicartWidget.length) refreshWidgetUI($minicartWidget);
        syncCheckoutGuards();
        if (document.body.classList.contains('template-cart') && !isRefreshingCartSection) {
          fetchCartSectionHtml();
        }
      }, 20);
    });

    // Initial sync
    $('[data-pp-giftwrap-widget]').each(function () {
      refreshWidgetUI($(this));
    });
    syncCheckoutGuards();
  }

  function startWhenReady() {
    if (window.jQuery) {
      jQuery(bindEvents);
    } else {
      setTimeout(startWhenReady, 40);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startWhenReady);
  } else {
    startWhenReady();
  }
})();
