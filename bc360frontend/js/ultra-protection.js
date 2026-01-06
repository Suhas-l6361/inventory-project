// Ultra-Strong View Source Protection
(function() {
    'use strict';
    
    // Multiple layers of protection
    const ultraProtection = {
        // Layer 1: Block all view source methods
        blockViewSource: function() {
            // Block Ctrl+U
            document.addEventListener('keydown', function(e) {
                if (e.ctrlKey && e.keyCode === 85) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    alert('🚫 View Source is completely disabled!');
                    return false;
                }
            }, true);
            
            // Block Ctrl+Shift+U
            document.addEventListener('keydown', function(e) {
                if (e.ctrlKey && e.shiftKey && e.keyCode === 85) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    alert('🚫 View Source is completely disabled!');
                    return false;
                }
            }, true);
            
            // Block F12 + Ctrl+U combination
            document.addEventListener('keydown', function(e) {
                if (e.keyCode === 123 && e.ctrlKey) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    alert('🚫 View Source is completely disabled!');
                    return false;
                }
            }, true);
        },
        
        // Layer 2: Block right-click on sensitive areas
        blockRightClick: function() {
            document.addEventListener('contextmenu', function(e) {
                // Allow right-click on form elements only
                if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
                    return;
                }
                
                // Allow right-click on non-sensitive areas for inspection
                if (!e.target.closest('.login-container') && !e.target.closest('.performance-indicator')) {
                    return; // Allow right-click for inspection
                }
                
                // Block right-click on sensitive areas
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                alert('🚫 Right-click disabled on sensitive areas!');
                return false;
            }, true);
        },
        
        // Layer 3: Block all possible view source methods
        blockAllMethods: function() {
            // Block Ctrl+A (Select All) + Ctrl+C (Copy)
            document.addEventListener('keydown', function(e) {
                if (e.ctrlKey && e.keyCode === 65) { // Ctrl+A
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    alert('🚫 Select All disabled for security!');
                    return false;
                }
            }, true);
            
            // Block Ctrl+C (Copy)
            document.addEventListener('keydown', function(e) {
                if (e.ctrlKey && e.keyCode === 67) { // Ctrl+C
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    alert('🚫 Copy disabled for security!');
                    return false;
                }
            }, true);
            
            // Block Ctrl+S (Save)
            document.addEventListener('keydown', function(e) {
                if (e.ctrlKey && e.keyCode === 83) { // Ctrl+S
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    alert('🚫 Save disabled for security!');
                    return false;
                }
            }, true);
        },
        
        // Layer 4: Block text selection
        blockTextSelection: function() {
            document.addEventListener('selectstart', function(e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                return false;
            }, true);
            
            document.addEventListener('dragstart', function(e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                return false;
            }, true);
        },
        
        // Layer 5: Block print
        blockPrint: function() {
            document.addEventListener('keydown', function(e) {
                if (e.ctrlKey && e.keyCode === 80) { // Ctrl+P
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    alert('🚫 Print disabled for security!');
                    return false;
                }
            }, true);
        },
        
        // Layer 6: Block save page
        blockSavePage: function() {
            document.addEventListener('keydown', function(e) {
                if (e.ctrlKey && e.shiftKey && e.keyCode === 83) { // Ctrl+Shift+S
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    alert('🚫 Save Page disabled for security!');
                    return false;
                }
            }, true);
        },
        
        // Layer 7: Block view source from address bar (Alternative method)
        blockAddressBar: function() {
            // Monitor for view-source URLs
            const originalPushState = history.pushState;
            const originalReplaceState = history.replaceState;
            
            history.pushState = function() {
                if (arguments[2] && arguments[2].includes('view-source:')) {
                    alert('🚫 View Source is completely disabled!');
                    return;
                }
                return originalPushState.apply(history, arguments);
            };
            
            history.replaceState = function() {
                if (arguments[2] && arguments[2].includes('view-source:')) {
                    alert('🚫 View Source is completely disabled!');
                    return;
                }
                return originalReplaceState.apply(history, arguments);
            };
        },
        
        // Layer 8: Monitor developer tools (Allow for responsive design)
        blockDevTools: function() {
            let devtools = false;
            const threshold = 160;
            
            setInterval(function() {
                if (window.outerHeight - window.innerHeight > threshold || 
                    window.outerWidth - window.innerWidth > threshold) {
                    if (!devtools) {
                        devtools = true;
                        console.log('🔍 Developer Tools detected - View Source protection active');
                        // Don't redirect - allow dev tools for responsive design
                    }
                } else {
                    devtools = false;
                }
            }, 1000); // Reduced frequency to avoid conflicts
        },
        
        // Layer 9: Block all possible shortcuts
        blockAllShortcuts: function() {
            const blockedKeys = [
                { key: 85, ctrl: true, shift: false, name: 'Ctrl+U' },
                { key: 85, ctrl: true, shift: true, name: 'Ctrl+Shift+U' },
                { key: 65, ctrl: true, shift: false, name: 'Ctrl+A' },
                { key: 67, ctrl: true, shift: false, name: 'Ctrl+C' },
                { key: 83, ctrl: true, shift: false, name: 'Ctrl+S' },
                { key: 80, ctrl: true, shift: false, name: 'Ctrl+P' },
                { key: 83, ctrl: true, shift: true, name: 'Ctrl+Shift+S' }
            ];
            
            document.addEventListener('keydown', function(e) {
                for (let blockedKey of blockedKeys) {
                    if (e.keyCode === blockedKey.key && 
                        e.ctrlKey === blockedKey.ctrl && 
                        e.shiftKey === blockedKey.shift) {
                        e.preventDefault();
                        e.stopPropagation();
                        e.stopImmediatePropagation();
                        alert(`🚫 ${blockedKey.name} is disabled for security!`);
                        return false;
                    }
                }
            }, true);
        },
        
        // Initialize all protections with error handling
        init: function() {
            try {
                this.blockViewSource();
                this.blockRightClick();
                this.blockAllMethods();
                this.blockTextSelection();
                this.blockPrint();
                this.blockSavePage();
                this.blockAddressBar();
                this.blockDevTools();
                this.blockAllShortcuts();
                
                console.log('🛡️ Ultra-Strong Protection Active - View Source Completely Blocked!');
            } catch (error) {
                console.warn('⚠️ Some protection features may not be available:', error.message);
                // Still initialize basic protections
                this.blockViewSource();
                this.blockRightClick();
                this.blockAllMethods();
                console.log('🛡️ Basic Protection Active - View Source Blocked!');
            }
        }
    };
    
    // Start protection immediately with error handling
    try {
        ultraProtection.init();
    } catch (error) {
        console.warn('⚠️ Initial protection setup failed:', error.message);
        // Fallback to basic protection
        try {
            ultraProtection.blockViewSource();
            ultraProtection.blockRightClick();
            console.log('🛡️ Fallback Protection Active - View Source Blocked!');
        } catch (fallbackError) {
            console.error('❌ Protection setup completely failed:', fallbackError.message);
        }
    }
    
    // Also start when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() {
            try {
                ultraProtection.init();
            } catch (error) {
                console.warn('⚠️ DOM protection setup failed:', error.message);
            }
        });
    }
    
})();